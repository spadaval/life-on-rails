package com.spadaval.lor.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.spadaval.lor.lab.labAnchor
import kotlinx.coroutines.delay
import kotlin.time.Instant
import kotlin.time.TimeSource

/*
 * The timer, drawn (lor-q5rj): one card for Home's `timer` block, My Day and the tile's sheet, and
 * one picker for what to time. The card is a name, a readout and full-size controls (Start;
 * Pause or Resume, Switch and Stop while one is going). Start and Switch open the picker: a search
 * field over a vertical list of intents, Unlabelled first.
 */

/** The clock the readout reads: [TimerUi.nowMs], moved on each second while a timer runs and [TimerUi.ticks]. */
@Composable
private fun rememberNow(ui: TimerUi): Long {
    val run = ui.run
    if (!ui.ticks || run == null || run.paused) return ui.nowMs
    var now by remember(ui.nowMs) { mutableLongStateOf(ui.nowMs) }
    LaunchedEffect(ui.nowMs) {
        val from = TimeSource.Monotonic.markNow()
        while (true) {
            delay(1_000)
            now = ui.nowMs + from.elapsedNow().inWholeMilliseconds
        }
    }
    return now
}

/**
 * The timer's card, without a face of its own: whoever places it gives it one (a block's card on
 * Home, a plate in My Day's Today, the sheet). [pick] opens the picker, for Start and Switch.
 * [compact] is My Day's: a smaller readout and, with no timer, one row; the same 48 dp controls.
 */
@Composable
fun TimerCard(ui: TimerUi, on: TimerActions, modifier: Modifier = Modifier, compact: Boolean = false, pick: () -> Unit) {
    val run = ui.run
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        when {
            // Nothing read: one line, and Retry when LoR said why. Never both, and never "reading" after a read failed.
            !ui.read && ui.down != null -> Row(verticalAlignment = Alignment.CenterVertically) {
                Failed(ui.down, Modifier.weight(1f).padding(end = 10.dp))
                Box(Modifier.labAnchor("timer-retry")) { Pill("Retry", onClick = on.retry) }
            }
            !ui.read -> Text("Reading LoR…", style = SmallText)
            // Idle in a page: one row, so Today is no taller for a timer that isn't running.
            compact && run == null -> {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("No timer running", style = BodyText.copy(color = Mute), modifier = Modifier.weight(1f).padding(end = 12.dp))
                    ActionButton("Start", Modifier.labAnchor("timer-start"), primary = true, enabled = !ui.busy, onClick = pick)
                }
                ui.failure?.let { Failed(it) }
            }
            else -> {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f).padding(end = 12.dp)) {
                        Text(
                            run?.name ?: "No timer running",
                            style = BodyText.copy(fontSize = if (compact) 15.sp else 17.sp, fontWeight = FontWeight.Medium, color = if (run == null) Mute else Txt),
                            maxLines = 2, overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            when {
                                run == null -> "Start one under a goal, a project or a task."
                                run.paused -> "Paused at ${LocalClock.time(Instant.fromEpochMilliseconds(run.pausedAtMs!!), ui.zone)}"
                                else -> "Since ${LocalClock.time(Instant.fromEpochMilliseconds(run.startMs), ui.zone)}"
                            },
                            style = SmallText,
                        )
                    }
                    if (run != null) {
                        Text(
                            elapsed(run.seconds(rememberNow(ui))),
                            // DESIGN.md: a big readout in condensed figures, amber while it runs.
                            style = Type.display.copy(fontSize = if (compact) 28.sp else 36.sp, lineHeight = if (compact) 30.sp else 38.sp, color = if (run.paused) Mute else Or),
                            maxLines = 1,
                            modifier = Modifier.labAnchor("timer-readout"),
                        )
                    }
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    val busy = ui.busy
                    if (run == null) {
                        ActionButton("Start", Modifier.weight(1f).labAnchor("timer-start"), primary = true, enabled = !busy, onClick = pick)
                    } else {
                        // One amber button at most: Resume, since a paused timer has one thing to do next.
                        ActionButton(if (run.paused) "Resume" else "Pause", Modifier.weight(1f).labAnchor("timer-pause"), primary = run.paused, enabled = !busy) { on.pause(!run.paused) }
                        ActionButton("Switch", Modifier.weight(1f).labAnchor("timer-switch"), enabled = !busy, onClick = pick)
                        ActionButton("Stop", Modifier.weight(1f).labAnchor("timer-stop"), enabled = !busy, onClick = on.stop)
                    }
                }
                ui.failure?.let { Failed(it) }
            }
        }
    }
}

/**
 * The timer where it lies in a page (Home's block, My Day's Today): the card, and its picker as a
 * dialog over the page while Start or Switch has it open.
 */
@Composable
fun TimerInPage(ui: TimerUi, on: TimerActions, modifier: Modifier = Modifier, compact: Boolean = false) {
    var picking by rememberSaveable { mutableStateOf(false) }
    TimerCard(ui, on, modifier, compact) { picking = true }
    if (picking) {
        Dialog(onDismissRequest = { picking = false }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
            // The one framed surface while it is open: a picker (DESIGN.md, On the phone).
            Box(Modifier.padding(horizontal = 12.dp, vertical = 24.dp).widthIn(max = 560.dp).fillMaxWidth().framedPanel().padding(16.dp)) {
                TimerPicker(ui, on, close = { picking = false })
            }
        }
    }
}

/**
 * The tile's sheet (lor-q5rj): the timer over whatever is on screen, with no widget on Home needed.
 * The picker takes the card's place in the same sheet, so one surface is framed at a time.
 * [picking] opens it on the picker, with [typed] in its search field.
 */
@Composable
fun TimerSheet(ui: TimerUi, on: TimerActions, close: () -> Unit, picking: Boolean = false, typed: String = "") {
    var pick by rememberSaveable { mutableStateOf(picking) }
    Box(
        Modifier.fillMaxSize().background(Scrim)
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = close),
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
                .labAnchor("timer-sheet")
                // Taps on the sheet itself don't reach the scrim.
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {}
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (pick) {
                TimerPicker(ui, on, close = { pick = false }, typed = typed)
            } else {
                Text("TIMER", style = Type.title)
                TimerCard(ui, on) { pick = true }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    QuietButton(onClick = close, colors = DismissColors, modifier = Modifier.labAnchor("timer-close")) { Text("Close") }
                }
            }
        }
    }
}

/**
 * What to time: a search field, an optional title, and the intents in a vertical list of 48 dp
 * rows, Unlabelled first, then those timed recently, then the rest. A row starts the timer under
 * it; [close] is called once LoR has taken it. When LoR refuses, the picker stays as it is, with
 * the title and the search still typed, and says why.
 */
@Composable
fun TimerPicker(ui: TimerUi, on: TimerActions, close: () -> Unit, typed: String = "") {
    var query by rememberSaveable { mutableStateOf(typed) }
    var title by rememberSaveable { mutableStateOf("") }
    var failure by rememberSaveable { mutableStateOf<String?>(null) }
    val read = on.choices()
    val busy = ui.busy
    val start = { id: String? ->
        failure = null
        on.start(id, title.trim()) { error -> if (error == null) close() else failure = error }
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(if (ui.run == null) "START A TIMER" else "SWITCH TIMER", style = Type.title)
        Field(query, "Search goals, projects and tasks", Modifier.labAnchor("timer-search"), maxLines = 1) { query = it }
        Field(title, "What are you doing? (optional)", Modifier.labAnchor("timer-title"), maxLines = 1) { title = it }
        Column(Modifier.fillMaxWidth().heightIn(max = 312.dp).verticalScroll(rememberScrollState())) {
            val choices = read?.choices
            val rows = (choices ?: TimerChoices()).rows(query)
            if (rows.unlabelled) PickRow(Timers.UNLABELLED, "No goal or project", "unlabelled", !busy) { start(null) }
            when {
                read == null -> Text("Reading your goals and tasks…", style = SmallText, modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp))
                choices == null -> Text(read.error.orEmpty(), style = SmallText, modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp))
                rows.isEmpty -> Text("Nothing matches \"${query.trim()}\".", style = SmallText, modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp))
                else -> {
                    if (rows.recent.isNotEmpty()) PickHead("Recent")
                    rows.recent.forEach { i -> PickRow(i.title, i.type, i.id, !busy) { start(i.id) } }
                    if (rows.recent.isNotEmpty() && rows.rest.isNotEmpty()) PickHead("Everything else")
                    rows.rest.forEach { i -> PickRow(i.title, i.type, i.id, !busy) { start(i.id) } }
                }
            }
        }
        failure?.let {
            Text(it, style = SmallText.copy(color = Txt), modifier = Modifier.fillMaxWidth().background(BadPlate, Round.small).labAnchor("timer-failure").padding(horizontal = 12.dp, vertical = 10.dp))
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
            if (busy) Text("Starting…", style = SmallText, modifier = Modifier.weight(1f))
            QuietButton(onClick = close, colors = DismissColors, modifier = Modifier.labAnchor("timer-cancel")) { Text("Cancel") }
        }
    }
}

/** A head over a group of the picker's rows, in the kicker's caps. */
@Composable
private fun PickHead(text: String) {
    Text(text.uppercase(), style = Type.label, modifier = Modifier.padding(start = 12.dp, end = 12.dp, top = 10.dp, bottom = 2.dp))
}

/** One thing to time: its title, and what kind of thing it is at the row's end. The whole row takes the press. */
@Composable
private fun PickRow(title: String, aside: String, key: String, enabled: Boolean, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = TouchTarget)
            .clip(Round.small)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .labAnchor("timer-pick:$key")
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, style = BodyText.copy(color = if (enabled) Txt else Mute), maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
        if (aside.isNotBlank()) Text(aside.replaceFirstChar { it.uppercase() }, style = SmallText, maxLines = 1, modifier = Modifier.padding(start = 12.dp))
    }
}
