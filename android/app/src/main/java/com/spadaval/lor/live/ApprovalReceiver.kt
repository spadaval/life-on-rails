package com.spadaval.lor.live

import android.app.Notification
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import com.spadaval.lor.t3.PendingRequest
import com.spadaval.lor.t3.T3Connection
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import java.util.concurrent.ConcurrentHashMap

internal enum class ApprovalDecision(val label: String, val action: String) {
    APPROVE("Approve", "com.spadaval.lor.live.APPROVE"),
    DENY("Deny", "com.spadaval.lor.live.DENY"),
}

/** Ensures at most one in-flight or completed response is sent per `(threadId, requestId)`. */
internal class ApprovalDeduplicator {
    private val claimed = ConcurrentHashMap.newKeySet<String>()

    private fun key(threadId: String, requestId: String) = "$threadId\u0000$requestId"

    fun tryClaim(threadId: String, requestId: String): Boolean = claimed.add(key(threadId, requestId))

    fun release(threadId: String, requestId: String) {
        claimed.remove(key(threadId, requestId))
    }
}

internal data class ApprovalTap(val threadId: String, val requestId: String, val decision: ApprovalDecision) {
    suspend fun dispatch(
        turns: List<LiveTurn>,
        respond: suspend (PendingRequest, Boolean) -> Long,
        dedup: ApprovalDeduplicator? = null,
    ): Boolean {
        // The notification may have been replaced, or the request answered on another client.
        val request = turns.firstNotNullOfOrNull { turn ->
            turn.approval?.takeIf { it.threadId == threadId && it.requestId == requestId }
        } ?: return false
        if (dedup != null && !dedup.tryClaim(threadId, requestId)) return false
        try {
            respond(request, decision == ApprovalDecision.APPROVE)
            return true
        } catch (e: Exception) {
            dedup?.release(threadId, requestId)
            throw e
        }
    }
}

class ApprovalReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val tap = parse(intent) ?: return
        if (!dedup.tryClaim(tap.threadId, tap.requestId)) return
        val result = goAsync()
        CoroutineScope(Dispatchers.Main).launch {
            try {
                // Application startup holds the shared connection, including after process death.
                withTimeout(8_000) {
                    val connection = T3Connection.get(context)
                    connection.status.first { it == T3Connection.Status.Live }
                    val sent = tap.dispatch(LiveTurns.of(connection.shell.value.threads), connection::respond)
                    if (!sent) dedup.release(tap.threadId, tap.requestId)
                    // The authoritative shell update changes the actions, or ends the Live Update.
                }
            } catch (e: Exception) {
                dedup.release(tap.threadId, tap.requestId)
                Toast.makeText(context, "Couldn’t confirm the T3 response. Check the thread.", Toast.LENGTH_LONG).show()
            } finally {
                result.finish()
            }
        }
    }

    companion object {
        private val dedup = ApprovalDeduplicator()
        internal fun addActions(context: Context, builder: Notification.Builder, request: PendingRequest?) {
            if (request == null) return
            for (decision in ApprovalDecision.entries) {
                val data = Uri.Builder().scheme("lor").authority("t3-approval")
                    .appendPath(request.threadId).appendPath(request.requestId).build()
                val intent = Intent(context, ApprovalReceiver::class.java).setAction(decision.action).setData(data)
                // The data and action also distinguish PendingIntents if two request codes hash alike.
                val code = 31 * data.hashCode() + decision.ordinal
                val pending = PendingIntent.getBroadcast(context, code, intent, PendingIntent.FLAG_IMMUTABLE)
                builder.addAction(Notification.Action.Builder(null, decision.label, pending).setAuthenticationRequired(true).build())
            }
        }

        internal fun parse(intent: Intent): ApprovalTap? {
            val decision = ApprovalDecision.entries.firstOrNull { it.action == intent.action } ?: return null
            val data = intent.data ?: return null
            if (data.scheme != "lor" || data.authority != "t3-approval") return null
            val ids = data.pathSegments
            if (ids.size != 2 || ids.any { it.isBlank() }) return null
            return ApprovalTap(ids[0], ids[1], decision)
        }
    }
}
