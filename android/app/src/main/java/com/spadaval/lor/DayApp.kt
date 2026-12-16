package com.spadaval.lor

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import com.spadaval.lor.agent.panelUi
import com.spadaval.lor.agent.rememberAgentModel
import com.spadaval.lor.agent.rememberPanelActions
import com.spadaval.lor.home.UndoBar
import com.spadaval.lor.home.UndoBarState
import com.spadaval.lor.live.AssistantNotifier
import com.spadaval.lor.lor.DayPage
import com.spadaval.lor.lor.LorPanel
import com.spadaval.lor.lor.rememberDayArrangement
import com.spadaval.lor.ui.*
import kotlinx.coroutines.launch

@Composable
internal fun DayApp(
    initialPage: DayPage = DayPage.TODAY,
    initialAssistantInbox: Boolean = false,
    launchSeq: Int = 0,
    settings: () -> Unit,
) {
    var page by rememberSaveable { mutableStateOf(initialPage) }
    var assistantInbox by rememberSaveable { mutableStateOf(initialAssistantInbox) }
    LaunchedEffect(launchSeq) {
        if (launchSeq > 0) {
            page = initialPage
            assistantInbox = initialAssistantInbox
        }
    }
    // A paused activity can keep the Assistant composition alive behind the lock screen.
    if (page == DayPage.ASSISTANT) {
        LifecycleResumeEffect(Unit) {
            AssistantNotifier.isDestinationOpen = true
            onPauseOrDispose { AssistantNotifier.isDestinationOpen = false }
        }
    }
    val model = rememberAgentModel(t3 = false, lists = true, assistant = true)
    val ui = panelUi(model)
    val actions = rememberPanelActions(model)
    val context = LocalContext.current
    // My Day's arrangement and pins live in layout.json (lor-iwab), read again on resume, as Settings reads it.
    val store = (context.applicationContext as LorApp).home
    LifecycleResumeEffect(store) {
        store.resume()
        onPauseOrDispose {}
    }
    val scope = rememberCoroutineScope()
    val undo = remember { UndoBarState() }
    val day = rememberDayArrangement { done, change ->
        scope.launch {
            store.edit(change = change)
                .onSuccess { if (it.undoable) undo.show(done) }
                .onFailure { undo.say("Can't: ${it.message}.", failed = true) }
        }
    }
    BackHandler(page != DayPage.TODAY) { page = DayPage.TODAY }
    val assistantAttention = (ui.lor.assistant.value?.attentionCount ?: 0) > 0
    Column(Modifier.fillMaxSize().background(Bg).safeDrawingPadding()) {
        Box(Modifier.weight(1f)) {
            key(page) {
                LorPanel(
                    ui,
                    actions,
                    page = page,
                    navigate = { page = it },
                    day = day,
                    arrange = { MainActivity.open(context, SettingsRoute.MY_DAY) },
                    assistantInbox = assistantInbox,
                )
            }
            UndoBar(undo, { scope.launch { store.undo().onFailure { undo.say("Can't: ${it.message}.", failed = true) } } }, Modifier.align(Alignment.BottomCenter).padding(bottom = 16.dp))
        }
        Row(Modifier.fillMaxWidth().background(Well)) {
            val tabs = listOf(
                DayPage.TODAY to "Today",
                DayPage.ASSISTANT to "Assistant",
                DayPage.TIME to "Time",
                DayPage.GOALS to "Goals",
                null to "Settings",
            )
            for ((tab, title) in tabs) {
                val active = page == tab
                val showDot = tab == DayPage.ASSISTANT && assistantAttention
                Column(
                    Modifier.weight(1f).selectable(active, role = Role.Tab, onClick = {
                        if (tab == null) settings() else {
                            if (tab == DayPage.ASSISTANT) assistantInbox = false
                            page = tab
                        }
                    }),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Spacer(Modifier.fillMaxWidth().height(2.dp).background(if (active) Or else Edge))
                    Row(
                        Modifier.padding(horizontal = 2.dp, vertical = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (showDot) {
                            Box(Modifier.padding(end = 4.dp).size(6.dp).background(Or, CircleShape))
                        }
                        Text(
                            title.uppercase(),
                            style = Type.title.copy(fontSize = 13.5.sp),
                            color = if (active) Or else Mute,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }
            }
        }
    }
}
