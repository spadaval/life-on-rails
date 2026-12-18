package com.spadaval.lor.agent

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.spadaval.lor.LorApp
import com.spadaval.lor.MainActivity
import com.spadaval.lor.collect.Launch
import com.spadaval.lor.collect.LaunchFrom
import com.spadaval.lor.collect.Launches
import com.spadaval.lor.data.Prefs
import com.spadaval.lor.lor.AssistantWrites
import com.spadaval.lor.lor.LorAssistant
import com.spadaval.lor.lor.LorWrites
import com.spadaval.lor.lor.parseT3ThreadLink
import com.spadaval.lor.net.DeviceHome
import com.spadaval.lor.net.timerReply
import com.spadaval.lor.ui.TimerChoices
import com.spadaval.lor.net.DevicePeople
import com.spadaval.lor.net.DeviceTasks
import com.spadaval.lor.net.LorClient
import com.spadaval.lor.net.LorReads
import com.spadaval.lor.t3.PendingRequest
import com.spadaval.lor.agent.ServiceState
import com.spadaval.lor.t3.T3Connection
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * The agent page's state, and that of LoR's blocks and the `lor` panel (lor-lz97), one per screen
 * that shows it: LoR's replies from the process's reader ([LorApp.reads]), the shared
 * [T3Connection], and what the cards are doing. [whileVisible] runs while home is on screen:
 * it holds the connection and the reader, which reads LoR every minute. When home leaves the screen
 * the connection is let go [RELEASE_AFTER_MS] later, so a quick trip to another app doesn't drop
 * and rebuild the socket. [scope] is the page's; [dispose] lets go at once.
 *
 * Each card action runs at most once at a time: its key is in [busy] until the call ends, and the
 * card's buttons are disabled meanwhile, since a command sent twice could act twice. The calls run
 * in the process's scope ([CardCalls]).
 */
class AgentModel(private val context: Context, private val scope: CoroutineScope) {
    val connection = T3Connection.get(context)
    private val prefs = Prefs(context)

    private val reads = (context.applicationContext as LorApp).reads
    /** The panels' writes to LoR (lor-rz50), held over the reader's replies until a read has them. */
    val writes: LorWrites = (context.applicationContext as LorApp).writes
    /** Assistant queue & inbox writes (`POST /device/assistant`). */
    val assistantWrites: AssistantWrites = (context.applicationContext as LorApp).assistantWrites
    /**
     * LoR's last good reply, with the writes it doesn't have yet ([LorWrites.home]); kept for the
     * process, so a recreated page starts with it (greyed until it is current).
     */
    val lor: DeviceHome? get() = writes.home(reads.home)
    /**
     * LoR as a service (lor-r36x): how the last read of `/device/home` ended, null until one has.
     * With [lor], My Day knows whether to draw itself, one card, or a banner over what it kept.
     */
    val lorState: ServiceState? get() = reads.state
    /**
     * T3 as a service: the connection's status as a [ServiceState], null while it connects. The
     * Agent page's gate reads it with what the shell has listed.
     */
    val t3State: ServiceState? get() = connection.status.value.link().state
    /** A read asked for by Retry is under way. */
    val retrying: Boolean get() = reads.retrying
    /** [lor] is current ([LorReads.current]); until then a kept [lor] is shown greyed. */
    val lorRead: Boolean get() = reads.current
    /** The cards' calls, one for the process (F4, lor-0fbs): a page built again sees a call still under way. */
    private val calls = (context.applicationContext as LorApp).cardCalls
    /** Requests answered from this page, hidden before the shell catches up. */
    val answered: Set<String> get() = calls.answered
    /** Card keys with a call under way. */
    val busy: Set<String> get() = calls.busy
    /** Why a card's last action failed, by card key. */
    val failures: Map<String, String> get() = calls.failures
    /** One line about the last thing the page couldn't do outside a card, such as opening T3; the next action clears it. */
    var notice by mutableStateOf<String?>(null)

    /** The open tasks and those done today, while a holder asks for the lists ([whileVisible]'s `lists`). */
    val tasks: LorReads.Kept<DeviceTasks> get() = reads.tasks
    /** Who to be in touch with, read with [tasks]. */
    val people: LorReads.Kept<DevicePeople> get() = reads.people
    /** Assistant work queue & two-way inbox, read while a holder asks for it ([whileVisible]'s `assistant`). */
    val assistant: LorReads.Kept<LorAssistant> get() = reads.assistant

    private var holding = false
    private var release: Job? = null

    /**
     * Holds what this screen shows while it is started: LoR's reader, with `/device/tasks` and
     * `/device/people` too when [lists], `/device/assistant` when [assistant], and the T3 connection when [t3].
     */
    suspend fun whileVisible(t3: Boolean = true, lists: Boolean = false, assistant: Boolean = false) {
        release?.cancel()
        if (t3 && !holding) {
            connection.start()
            holding = true
        }
        try {
            reads.hold(lists = lists, assistant = assistant)
        } finally {
            release = scope.launch {
                delay(RELEASE_AFTER_MS)
                letGo()
            }
        }
    }

    fun dispose() {
        release?.cancel()
        letGo()
    }

    private fun letGo() {
        if (holding) connection.stop()
        holding = false
    }

    /** Reads LoR now instead of at the next minute, and has T3 connect again now instead of at its next try. */
    fun retry() {
        reads.retry()
        connection.retry()
    }

    /** The intents a timer can start under (`GET /device/state`'s `recent` and `intents`), for the timer's picker. Throws when LoR can't be read. */
    suspend fun timerChoices(): TimerChoices =
        withContext(Dispatchers.IO) { timerReply(LorClient(prefs.serverSettings).state(prefs.deviceName)).choices }

    /** Runs a card's call once; on success the request is hidden, on failure the card says why. */
    fun act(key: String, request: PendingRequest?, call: suspend () -> Unit) {
        if (key in busy) return
        notice = null
        calls.act(key, request?.requestId, call)
    }

    fun approve(card: T3Card, approve: Boolean) {
        val request = card.request ?: return
        act(card.key, request) { connection.respond(request, approve) }
    }

    fun answer(card: T3Card, answers: Map<String, Any>) {
        val request = card.request ?: return
        act(card.key, request) { connection.answer(request, answers) }
    }

    /** Opens the T3 app at [threadId] on the paired server. */
    fun openThread(threadId: String, from: LaunchFrom) {
        notice = null
        scope.launch {
            notice = try {
                T3App.open(context, connection.environmentId(), threadId, from)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                "Can't open T3 right now."
            }
        }
    }

    /** Opens LoR's dashboard at [path] in the browser, beside home on a large screen. */
    fun openLor(path: String, from: LaunchFrom) {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(prefs.serverUrl + path))
            .addFlags(T3App.flags(context))
        notice = try {
            context.startActivity(intent)
            // The app that takes the link: the browser, or null when Android asks which one.
            val pkg = context.packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)
                ?.activityInfo?.packageName?.takeIf { it != "android" }
            Launches.record(context, Launch(from, pkg, label = pkg?.let { Launches.label(context, it) }, url = intent.dataString))
            null
        } catch (e: ActivityNotFoundException) {
            "No browser can open LoR."
        }
    }

    /** Opens an external `http(s)://` URL, a `t3-thread://` link, or a LoR relative path (`/…`) from a work item's `source_link`. */
    fun openLink(urlOrPath: String, from: LaunchFrom) {
        val trimmed = urlOrPath.trim()
        if (trimmed.startsWith("/")) return openLor(trimmed, from)
        parseT3ThreadLink(trimmed)?.let { (envId, threadId) ->
            if (envId != null) {
                notice = T3App.open(context, envId, threadId, from)
            } else {
                openThread(threadId, from)
            }
            return
        }
        if (!trimmed.startsWith("http://", ignoreCase = true) && !trimmed.startsWith("https://", ignoreCase = true)) {
            notice = "Can't open that link."
            return
        }
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(trimmed)).addFlags(T3App.flags(context))
        notice = try {
            context.startActivity(intent)
            val pkg = context.packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)
                ?.activityInfo?.packageName?.takeIf { it != "android" }
            Launches.record(context, Launch(from, pkg, label = pkg?.let { Launches.label(context, it) }, url = intent.dataString))
            null
        } catch (e: ActivityNotFoundException) {
            "No browser can open that link."
        }
    }

    /** Opens the LoR app straight to the Assistant destination (from Home's My Day panel). */
    fun openAssistant() {
        notice = null
        MainActivity.openAssistant(context, inbox = true)
    }

    companion object {
        private const val RELEASE_AFTER_MS = 30_000L
    }
}

/**
 * The cards' calls (approve, answer) and what the cards show of them. Each runs at most once at a
 * time, and in [work], the process's scope ([LorApp.scope]) rather than the page's, so leaving the
 * agent page (a move two cells away, a recreated home) never cancels a call under way (F4 from T3
 * Launcher 3.3, as quick send's send already runs). One is held for the process
 * ([LorApp.cardCalls]), so an agent page built again while a call runs shows it busy and won't
 * send it twice (lor-0fbs). [describe] puts a failure in plain words.
 */
class CardCalls(private val work: CoroutineScope, private val describe: (Exception) -> String) {
    /** Requests answered, hidden before the shell catches up. */
    var answered by mutableStateOf(emptySet<String>())
        private set
    /** Card keys with a call under way. */
    var busy by mutableStateOf(emptySet<String>())
        private set
    /** Why a card's last call failed, by card key. */
    var failures by mutableStateOf(emptyMap<String, String>())
        private set

    /** Runs [call] for the card [key] unless one is under way; on success [requestId], if any, is answered. */
    fun act(key: String, requestId: String?, call: suspend () -> Unit): Job? {
        if (key in busy) return null
        busy = busy + key
        failures = failures - key
        return work.launch {
            try {
                call()
                if (requestId != null) answered = answered + requestId
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                failures = failures + (key to describe(e))
            } finally {
                busy = busy - key
            }
        }
    }
}
