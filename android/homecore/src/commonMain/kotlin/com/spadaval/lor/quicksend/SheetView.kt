package com.spadaval.lor.quicksend

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import com.spadaval.lor.agent.Gates
import com.spadaval.lor.agent.ServiceState
import com.spadaval.lor.agent.T3Link
import com.spadaval.lor.lab.labAnchor
import com.spadaval.lor.ui.ActionButton
import com.spadaval.lor.ui.BadPlate
import com.spadaval.lor.ui.BodyText
import com.spadaval.lor.ui.Field
import com.spadaval.lor.ui.PanelFace
import com.spadaval.lor.ui.Pill
import com.spadaval.lor.ui.Round
import com.spadaval.lor.ui.Scrim
import com.spadaval.lor.ui.Segmented
import com.spadaval.lor.ui.SmallText
import com.spadaval.lor.ui.Txt
import com.spadaval.lor.ui.Type
import com.spadaval.lor.ui.framedPanel

/*
 * Quick Capture (lor-r36x): the one sheet for getting something out of your head, from anywhere.
 * Three kinds, picked by the chips at its top: a Task and a Note go to LoR; Ask Agent starts a new
 * T3 thread, in the project [Destination] chooses or the one tapped, with the assistant's
 * screenshot when there is one. It replaces the Agent page's capture menu and its dialog, and the
 * quick-send sheet (T3 Launcher, Increment 4), which was Ask Agent alone. The app's
 * `QuickSendActivity` holds the T3 connection and sends; this draws the sheet from [SheetUi]
 * (lor-rgx4). What is typed, picked and attached is the sheet's own, kept across a fold and started
 * over by each new opening ([SheetUi.opened]).
 */

/** What the sheet captures. [wire] is `POST /device/capture`'s `kind`; Ask Agent goes to T3 instead. */
enum class CaptureMode(val label: String, val wire: String?, val hint: String, val send: String, val goes: String?) {
    TASK("Task", "task", "What needs doing?", "Add task", "Adds a task in LoR."),
    NOTE("Note", "note", "Write a note", "Save note", "Saves a note to your LoR inbox."),
    ASK("Ask Agent", null, "What should the agent do?", "Send", null),
}

/** The assistant's screenshot: [image] once taken (null while [done] is false, or when the app refused one), the app's name, and what the browser showed. */
data class Shot(val image: ImageBitmap? = null, val done: Boolean = false, val appLabel: String? = null, val uris: List<String> = emptyList())

data class SheetUi(
    val link: T3Link = T3Link.NOT_PAIRED,
    /** The shell's first snapshot has arrived, with the projects. */
    val loaded: Boolean = false,
    /** Project id to title. */
    val projects: Map<String, String> = emptyMap(),
    /** Thread id to its project id, for what is on screen. */
    val threads: Map<String, String> = emptyMap(),
    /** A send is under way: the sheet can't be closed, and won't send again. */
    val sending: Boolean = false,
    /** The assistant's screenshot; null when the sheet wasn't opened by the assistant. */
    val shot: Shot? = null,
    /** What the field starts with. */
    val initial: String = "",
    /** Bumped by each opening, so the sheet starts over. */
    val opened: Int = 0,
    /** The kind the sheet opens on: Ask Agent from the Agent page, Home, the tile and the assistant; Task from My Day. */
    val mode: CaptureMode = CaptureMode.ASK,
    val note: NoteUi = NoteUi(),
)

/**
 * The sheet's actions. [send] starts a thread in a project with the text, and the screenshot when
 * [attach]; [save] sends a Task to LoR and [note] owns durable Note actions. Each one's last argument gets null on success,
 * else why it failed, in plain words.
 */
class SheetActions(
    val close: () -> Unit = {},
    val note: NoteActions = NoteActions(),
    val send: (projectId: String, projectTitle: String, text: String, attach: Boolean, done: (String?) -> Unit) -> Unit = { _, _, _, _, _ -> },
    val save: (mode: CaptureMode, text: String, done: (String?) -> Unit) -> Unit = { _, _, _ -> },
)

@Composable
fun QuickSendSheet(ui: SheetUi, on: SheetActions) {
    // Saved, so a fold, unfold or rotation keeps a half-typed prompt; a new opening starts over.
    var text by rememberSaveable(ui.opened) { mutableStateOf(ui.initial) }
    var editorGeneration by rememberSaveable(ui.opened) { mutableStateOf(0L) }
    var mode by rememberSaveable(ui.opened) { mutableStateOf(ui.mode) }
    var picked by rememberSaveable(ui.opened) { mutableStateOf<String?>(null) }
    var attach by rememberSaveable(ui.opened) { mutableStateOf(true) }
    var failure by rememberSaveable(ui.opened) { mutableStateOf<String?>(null) }
    var retiring by rememberSaveable(ui.opened, ui.note.operation) { mutableStateOf(false) }
    val note = mode == CaptureMode.NOTE
    val ask = mode == CaptureMode.ASK
    val capture = ui.shot
    val choice = Destination.choose(text, ui.projects, ui.threads, capture?.let { Destination.Screen(it.uris) }, picked)
    val target = choice.projectId
    val dismiss = { if (!ui.sending) on.close() }
    val lifetime = remember(ui.opened) { SheetLifetime() }
    DisposableEffect(lifetime) { onDispose { lifetime.active = false } }
    val completionKey = SheetEdit(ui.opened, mode, editorGeneration)
    val currentEdit by rememberUpdatedState(completionKey)
    val done: (String?) -> Unit = { error ->
        if (lifetime.active && completionKey == currentEdit) {
            if (error == null) on.close() else failure = error
        }
    }

    Box(
        Modifier
            .fillMaxSize()
            .background(Scrim)
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = dismiss),
    ) {
        Column(
            Modifier
                .align(Alignment.BottomCenter)
                .imePadding()
                .navigationBarsPadding()
                .padding(8.dp)
                .widthIn(max = 560.dp)
                .fillMaxWidth()
                .framedPanel(PanelFace)
                // Taps on the sheet itself don't reach the scrim.
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {}
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("QUICK CAPTURE", style = Type.title)
            Segmented(CaptureMode.entries.map { it.label }, mode.ordinal, anchor = { "mode:${CaptureMode.entries[it].name.lowercase()}" }) {
                mode = CaptureMode.entries[it]
                failure = null
            }
            if (note) {
                Text("Note draft", style = SmallText)
                PromptField(ui.field(mode, text), mode.hint, ui.opened) { editorGeneration++; on.note.edit(it) }
                if (ui.initial.isNotEmpty()) ActionButton("Use incoming text", enabled = !ui.note.storageBlocked) { editorGeneration++; on.note.edit(ui.initial) }
                ui.note.submitted?.let { original ->
                    Text("Original submitted Note", style = Type.title)
                    SelectionContainer { Text(original, style = BodyText) }
                    Text("Recovery uses these original words. Your draft above is separate.", style = SmallText)
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        ActionButton("Check status", enabled = !ui.note.busy) { on.note.check() }
                        if (ui.note.review == null) ActionButton("Retry submitted Note", enabled = !ui.note.busy) { on.note.retry() }
                    }
                    ui.note.review?.let { review ->
                        var reviewing by remember(ui.opened, review) { mutableStateOf(false) }
                        ActionButton("I reviewed the inbox", enabled = !ui.note.busy) { reviewing = true }
                        if (reviewing) {
                            Text("A missing receipt after restart cannot prove the original was not saved. Retry only after reviewing the inbox.", style = SmallText)
                            ActionButton("Retry after inbox review", enabled = !ui.note.busy) { reviewing = false; on.note.reviewedRetry(review) }
                        }
                    }
                    ActionButton("Remove phone copy", enabled = !ui.note.busy) { retiring = true }
                    if (retiring) {
                        Text("This cannot undo a server save. Remove only after reviewing the original Note and its status.", style = SmallText)
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            ActionButton("Keep submission") { retiring = false }
                            ActionButton("Confirm removal", enabled = !ui.note.busy) { retiring = false; on.note.retire() }
                        }
                    }
                }
                ui.note.message?.let { Text(it, style = SmallText) }
            } else PromptField(ui.field(mode, text), mode.hint, ui.opened) { editorGeneration++; text = it; failure = null }
            if (ask) {
                val line = askLine(ui, target)
                if (line != null) Text(line, style = SmallText)
                if (ui.link == T3Link.LIVE || ui.loaded) Projects(ui.projects, target) { picked = it }
                if (capture != null) ShotRow(capture, attach) { attach = !attach }
            } else {
                Text(mode.goes.orEmpty(), style = SmallText)
            }
            failure?.let {
                Text(it, style = SmallText.copy(color = Txt), modifier = Modifier.fillMaxWidth().background(BadPlate, Round.small).padding(horizontal = 12.dp, vertical = 10.dp))
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End)) {
                Box(Modifier.labAnchor("capture-cancel")) { ActionButton("Cancel", enabled = !ui.sending) { on.close() } }
                val ready = if (note) ui.note.canSave() else if (ask) ui.link == T3Link.LIVE && target != null && choice.text.isNotBlank() else text.isNotBlank()
                Box(Modifier.labAnchor("capture-send")) {
                    ActionButton(if (ui.busy(mode)) "Sending…" else mode.send, primary = true, enabled = ready && !ui.busy(mode)) {
                        if (note) on.note.save()
                        else if (ask) on.send(target!!, ui.projects[target] ?: target, choice.text, attach, done)
                        else on.save(mode, text.trim(), done)
                    }
                }
            }
        }
    }
}

/** Under the field for Ask Agent: where the thread will start, or the one thing in the way. */
private fun askLine(ui: SheetUi, target: String?): String? = when (val state = ui.link.state) {
    ServiceState.Ready -> when {
        !ui.loaded -> "Connecting to T3…"
        target == null -> "Pick a project for this thread."
        else -> "Starts a new thread in ${ui.projects[target]}."
    }
    null -> "Connecting to T3…"
    else -> Gates.t3Line(state)
}

/** Every project as a chip, the Inbox first; the chosen one is filled. One tap picks another. */
@Composable
private fun Projects(projects: Map<String, String>, chosen: String?, pick: (String) -> Unit) {
    if (projects.isEmpty()) return
    val ordered = projects.entries.sortedWith(
        compareBy<Map.Entry<String, String>> { !it.value.equals(Destination.INBOX, ignoreCase = true) }.thenBy { it.value.lowercase() },
    )
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        ordered.forEach { (id, title) -> Pill(title, primary = id == chosen, chip = true) { pick(id) } }
    }
}

/** The screenshot the assistant took, small, with a tap to leave it out or put it back. */
@Composable
private fun ShotRow(capture: Shot, attach: Boolean, toggle: () -> Unit) {
    val bitmap = capture.image
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        when {
            bitmap != null && attach -> Image(
                bitmap,
                contentDescription = "Screenshot",
                contentScale = ContentScale.Crop,
                modifier = Modifier.height(72.dp).widthIn(max = 40.dp).clip(Round.small),
            )
            bitmap != null -> {}
            !capture.done -> Text("Taking a screenshot…", style = SmallText)
            else -> Text("No screenshot for this screen.", style = SmallText)
        }
        if (bitmap != null) {
            Column(Modifier.weight(1f)) {
                Text(if (attach) "Screenshot attached" else "Screenshot left out", style = BodyText)
                capture.appLabel?.let { Text(it, style = SmallText) }
            }
            Pill(if (attach) "Remove" else "Attach") { toggle() }
        }
    }
}

/** What is being captured, focused on each opening. */
@Composable
private fun PromptField(value: String, hint: String, opened: Int, onChange: (String) -> Unit) {
    val focus = remember { FocusRequester() }
    LaunchedEffect(opened) { runCatching { focus.requestFocus() } }
    Field(value, hint, Modifier.focusRequester(focus).labAnchor("capture-field"), maxLines = 6, onChange = onChange)
}
