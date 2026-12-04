package com.spadaval.lor.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import com.spadaval.lor.LorApp
import com.spadaval.lor.lor.LorWrites
import com.spadaval.lor.net.timerReply
import com.spadaval.lor.data.Prefs
import com.spadaval.lor.net.LorClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

/** The Timer tab: reads and drives LoR's timer; [TimerTab] draws it. */
@Composable
fun TimerScreen() {
    val context = LocalContext.current
    val prefs = remember { Prefs(context) }
    val writes = (context.applicationContext as LorApp).writes
    var state by remember { mutableStateOf<TimerReply?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val busy = LorWrites.TIMER in writes.busy
    var title by remember { mutableStateOf("") }
    var showAll by remember { mutableStateOf(false) }
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }

    val lastWrite = writes.timer
    LaunchedEffect(lastWrite) {
        // A completed write cancels an older read before its response can replace the new state.
        lastWrite?.let { state = it.reply }
        while (true) {
            val reply = withContext(Dispatchers.IO) {
                runCatching { timerReply(LorClient(prefs.serverSettings).state(prefs.deviceName)) }
            }
            reply.onSuccess { state = it; error = null }.onFailure { error = LorClient.describe(it) }
            delay(30_000)
        }
    }
    LaunchedEffect(Unit) {
        while (true) {
            now = System.currentTimeMillis()
            delay(1_000)
        }
    }

    TimerTab(
        TimerUi(state, writes.failures[LorWrites.TIMER] ?: error, busy, title, showAll, now),
        TimerActions(
            title = { title = it },
            start = { id ->
                writes.timer("start", id, title)
                title = ""
                showAll = false
            },
            stop = { writes.timer("stop") },
            pause = { pause -> writes.timer(if (pause) "pause" else "resume") },
            showAll = { showAll = !showAll },
        ),
    )
}
