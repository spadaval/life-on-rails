package com.spadaval.lor.lor

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import com.spadaval.lor.LorApp
import com.spadaval.lor.agent.Kept
import com.spadaval.lor.agent.LorUi
import com.spadaval.lor.agent.PanelActions
import com.spadaval.lor.agent.PanelUi
import com.spadaval.lor.data.Prefs
import com.spadaval.lor.net.ServerSettings
import com.spadaval.lor.ui.LorTheme

// Only in the dedicated synthetic build. No exported links or address overrides.
class InboxTrial : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        check(com.spadaval.lor.BuildConfig.NOTE_REHEARSAL)
        val app = application as LorApp
        val fixture = ServerSettings("http://127.0.0.1:42875")
        check(fixture.problem() == null)
        Prefs(this).apply {
            serverSettings = fixture
            deviceName = "fictional-phone"
        }
        val reads = app.reads
        val writes = app.assistantWrites
        setContent { LorTheme {
            val reply = reads.assistant
            LaunchedEffect(reads) { reads.refreshAssistant() }
            val ui = PanelUi(lor = LorUi(
                state = reply.state,
                current = reply.current,
                retrying = reads.refreshingAssistant,
                assistant = Kept(reply.value, reply.state, reply.current),
                assistantUi = writes.ui(),
                now = kotlin.time.Instant.fromEpochMilliseconds(System.currentTimeMillis()),
            ))
            val actions = PanelActions(
                retry = { reads.refreshAssistant() },
                assistant = AssistantActions(
                    refresh = { writes.refresh() },
                    act = { work, action -> writes.act(work, action) },
                    editAnswer = { id, text -> writes.editAnswer(id, text) },
                    editDraft = { text -> writes.editDraft(text) },
                    selectReplyTo = { id -> writes.selectReplyTo(id) },
                    send = { writes.sendMessage() },
                    startOver = { writes.startOver() },
                    markRead = { id -> writes.markRead(id) },
                ),
            )
            Column(Modifier.fillMaxSize().systemBarsPadding()) {
                Text("Fictional inbox · delivery check", color = androidx.compose.ui.graphics.Color.White)
                AssistantPanel(ui, actions, initialInbox = true)
            }
        } }
    }
}
