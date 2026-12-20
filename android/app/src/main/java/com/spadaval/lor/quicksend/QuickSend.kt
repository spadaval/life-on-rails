package com.spadaval.lor.quicksend

import android.content.Context
import android.content.Intent
import android.util.Log
import android.widget.Toast
import com.spadaval.lor.LorApp
import com.spadaval.lor.data.Prefs
import com.spadaval.lor.net.LorClient
import com.spadaval.lor.t3.T3Connection
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Quick Capture (lor-r36x; quick send, T3 Launcher Increment 4, was its Ask Agent alone): opening
 * the sheet ([QuickSendActivity]) from each entry point, and what it sends. Ask Agent starts a T3
 * thread ([send]); a Task or a Note goes to LoR ([save]). Either runs in the process's scope, not
 * the sheet's, so closing or losing the sheet never drops something that has gone out: it still
 * ends in a toast saying where it went, or why it didn't.
 */
object QuickSend {
    /** Where the sheet was opened from. My Day's button opens it on Task; every other on Ask Agent. */
    enum class From {
        AGENT, MY_DAY, HOME, TILE, ASSIST;

        val mode: CaptureMode get() = if (this == MY_DAY) CaptureMode.TASK else CaptureMode.ASK
    }

    private const val EXTRA_FROM = "from"
    private const val EXTRA_TEXT = "text"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    private val _sending = MutableStateFlow(false)
    /** True while a send is under way; the sheet can't be closed meanwhile, and won't send again. */
    val sending: StateFlow<Boolean> = _sending.asStateFlow()

    /** [text], when given, is what the sheet's field starts with (a search that matched no app, launcher polish 3.4). */
    fun intent(context: Context, from: From, text: String? = null): Intent =
        Intent(context, QuickSendActivity::class.java)
            .putExtra(EXTRA_FROM, from.name)
            .apply { text?.let { putExtra(EXTRA_TEXT, it) } }
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)

    fun open(context: Context, from: From, text: String? = null) = context.startActivity(intent(context, from, text))

    fun text(intent: Intent?): String = intent?.getStringExtra(EXTRA_TEXT)
        ?: intent?.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString().orEmpty()

    fun from(intent: Intent?): From =
        intent?.getStringExtra(EXTRA_FROM)?.let { name -> From.entries.firstOrNull { it.name == name } } ?: From.AGENT

    /** Task's existing capture path. Note has its own durable editor and recovery controls. */
    fun save(context: Context, mode: CaptureMode, text: String, done: (String?) -> Unit) {
        if (mode != CaptureMode.TASK) {
            done("Use the Note recovery controls to save a Note.")
            return
        }
        val kind = mode.wire ?: return
        if (_sending.value) return
        _sending.value = true
        val app = context.applicationContext as LorApp
        val prefs = Prefs(app)
        scope.launch {
            val failure = try {
                withContext(Dispatchers.IO) { LorClient(prefs.serverSettings).capture(kind, text, prefs.deviceName) }
                null
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                LorClient.describe(e)
            } finally {
                _sending.value = false
            }
            if (failure == null) {
                app.reads.refresh()
                Toast.makeText(app, if (mode == CaptureMode.TASK) "Task added." else "Note saved.", Toast.LENGTH_SHORT).show()
            }
            done(failure)
        }
    }

    /**
     * Starts a new thread in [projectId] with [text] and the optional [image]. [done] gets null on
     * success, else why it failed; it runs on the main thread even if the sheet is gone, so it must
     * not hold the sheet beyond checking whether it still exists.
     */
    fun send(context: Context, projectId: String, projectTitle: String, text: String, image: T3Connection.Image?, done: (String?) -> Unit) {
        if (_sending.value) return
        _sending.value = true
        val app = context.applicationContext
        val connection = T3Connection.get(app)
        connection.start()
        scope.launch {
            val failure = try {
                connection.launch(projectId, text, image = image)
                null
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.w("QuickSend", "launch failed: ${T3Connection.describe(e)}")
                T3Connection.describe(e)
            } finally {
                connection.stop()
                _sending.value = false
            }
            if (failure == null) Toast.makeText(app, "Started in $projectTitle.", Toast.LENGTH_SHORT).show()
            // The sheet shows why in its own words; a failure's detail stays in the log.
            done(failure?.let { "T3 didn't take it. Check the connection and try again." })
        }
    }
}
