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

private const val DENY = "com.spadaval.lor.live.DENY"

/** Ensures at most one in-flight or completed response is sent per `(threadId, requestId)`. */
internal class ApprovalDeduplicator {
    private val claimed = ConcurrentHashMap.newKeySet<String>()

    private fun key(threadId: String, requestId: String) = "$threadId\u0000$requestId"

    fun tryClaim(threadId: String, requestId: String): Boolean = claimed.add(key(threadId, requestId))

    fun release(threadId: String, requestId: String) {
        claimed.remove(key(threadId, requestId))
    }
}

internal data class ApprovalTap(val threadId: String, val requestId: String) {
    suspend fun dispatch(
        turns: List<LiveTurn>,
        deny: suspend (PendingRequest) -> Long,
        dedup: ApprovalDeduplicator? = null,
    ): Boolean {
        // The notification may have been replaced, or the request answered on another client.
        val request = turns.firstNotNullOfOrNull { turn ->
            turn.approval?.takeIf { it.threadId == threadId && it.requestId == requestId }
        } ?: return false
        if (dedup != null && !dedup.tryClaim(threadId, requestId)) return false
        try {
            deny(request)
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
                    val sent = tap.dispatch(LiveTurns.of(connection.shell.value.threads), connection::deny)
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
        internal fun addActions(context: Context, builder: Notification.Builder, request: PendingRequest?, review: PendingIntent?) {
            if (request == null) return
            val data = Uri.Builder().scheme("lor").authority("t3-approval")
                .appendPath(request.threadId).appendPath(request.requestId).build()
            val intent = Intent(context, ApprovalReceiver::class.java).setAction(DENY).setData(data)
            val pending = PendingIntent.getBroadcast(context, data.hashCode(), intent, PendingIntent.FLAG_IMMUTABLE)
            builder.addAction(Notification.Action.Builder(null, "Deny", pending).setAuthenticationRequired(true).build())
            if (review != null) {
                builder.addAction(Notification.Action.Builder(null, "Review in T3", review).setAuthenticationRequired(true).build())
            }
        }

        internal fun parse(intent: Intent): ApprovalTap? {
            // Older notifications may still hold an APPROVE broadcast. Never honor one.
            if (intent.action != DENY) return null
            val data = intent.data ?: return null
            if (data.scheme != "lor" || data.authority != "t3-approval") return null
            val ids = data.pathSegments
            if (ids.size != 2 || ids.any { it.isBlank() }) return null
            return ApprovalTap(ids[0], ids[1])
        }
    }
}
