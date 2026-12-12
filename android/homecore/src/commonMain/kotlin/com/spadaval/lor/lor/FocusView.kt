package com.spadaval.lor.lor

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.spadaval.lor.agent.LorUi
import com.spadaval.lor.agent.PanelActions
import com.spadaval.lor.agent.Tap
import com.spadaval.lor.lab.labAnchor
import com.spadaval.lor.ui.*
import kotlin.math.roundToInt
import kotlin.time.Instant

enum class DayPage { TODAY, TIME, GOALS }

internal fun minutesLabel(minutes: Int): String = when {
    minutes < 60 -> "${minutes}m"
    minutes % 60 == 0 -> "${minutes / 60}h"
    else -> "${minutes / 60}h ${minutes % 60}m"
}

@Composable
internal fun StartHere(lor: LorUi, on: PanelActions, id: String?, note: String? = null, again: Boolean = false) {
    val running = lor.home?.day?.running
    if (running != null && running.matches(id, note)) {
        Text(if (running.paused) "Paused" else "Running", style = Type.bodySmall, color = Or)
        return
    }
    var failure by remember(id, note) { mutableStateOf<String?>(null) }
    Column(Modifier.widthIn(max = 106.dp)) {
        val label = if (lor.home?.day?.running != null) "Switch" else if (again) "Restart" else "Start"
        Pill(label, enabled = LorUi.TIMER !in lor.busy) {
            failure = null
            on.timer("start", id, note?.take(200)) { failure = it }
        }
        failure?.let { Text(it, style = Type.bodySmall, color = Bad) }
    }
}

@Composable
private fun FocusRow(title: String, detail: String, open: () -> Unit, progress: Float? = null, anchor: String? = null, action: @Composable () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(start = 18.dp, end = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).then(if (anchor != null) Modifier.labAnchor(anchor) else Modifier).clickable(onClick = open).padding(vertical = 9.dp, horizontal = 2.dp)) {
            Text(title, style = Type.button, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(detail, style = Type.bodySmall)
            if (progress != null) {
                Spacer(Modifier.height(7.dp))
                Box(Modifier.fillMaxWidth().height(3.dp).background(Edge, Round.pill)) {
                    Box(Modifier.fillMaxWidth(progress.coerceIn(0f, 1f)).fillMaxHeight().background(Or, Round.pill))
                }
            }
        }
        Spacer(Modifier.width(12.dp))
        action()
    }
}

internal fun hoursLabel(h: Double): String = if (h <= 0.0) "0h" else minutesLabel((h * 60).roundToInt().coerceAtLeast(1))

@Composable
internal fun GoalCard(lor: LorUi, on: PanelActions, focus: DayFocus, full: Boolean, navigate: ((DayPage) -> Unit)?) {
    // On Goals a goal opens in place, to its four weeks; elsewhere a tap goes to Goals.
    var open by remember { mutableStateOf(emptySet<String>()) }
    SectionCard("Goals", "Last 7 days") {
        if (focus.goals.isEmpty()) Unseen("No active goals.")
        for (g in focus.goals.take(if (full) Int.MAX_VALUE else 3)) {
            val target = g.target?.takeIf { it > 0 }
            val spent = if (g.hours > 0) minutesLabel((g.hours * 60).roundToInt()) else "No time logged"
            val weeks = g.history?.weeks?.takeIf { full }?.joinToString(" · ", prefix = "\n4 weeks: ") { hoursLabel(it.hours) } ?: ""
            val detail = spent + (target?.let { " / " + minutesLabel((it * 60).roundToInt()) } ?: "") + weeks
            val expanded = g.id in open
            key(g.id) {
                FocusRow(g.title, detail, {
                    if (full && g.history != null) open = if (expanded) open - g.id else open + g.id
                    else on.openLor("/goals?id=${g.id}", Tap.CARD)
                }, target?.takeIf { g.hours > 0 }?.let { (g.hours / it).toFloat() }, anchor = "goal:${g.id}") {
                    StartHere(lor, on, g.id)
                }
                if (expanded) g.history?.let { GoalHistoryRows(on, g, it, target) }
            }
        }
        Link(if (full) "Manage goals" else "All goals") {
            if (!full && navigate != null) navigate(DayPage.GOALS) else on.openLor("/goals", Tap.CARD)
        }
    }
}

@Composable
private fun Caption(text: String) {
    Text(text.uppercase(), Modifier.padding(start = 20.dp, top = 10.dp, bottom = 2.dp), style = Type.bodySmall, color = Dim)
}

@Composable
private fun Fact(left: String, right: String? = null, color: androidx.compose.ui.graphics.Color = Txt, open: (() -> Unit)? = null) {
    Row(
        Modifier.fillMaxWidth().then(if (open != null) Modifier.clickable(onClick = open) else Modifier).padding(start = 20.dp, end = 14.dp, top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Text(left, Modifier.weight(1f), style = Type.bodySmall, color = color)
        if (right != null) Text(right, Modifier.padding(start = 10.dp), style = Type.bodySmall, color = Mute)
    }
}

/** A goal's four weeks on one scale, where the hours came from, its sessions (each opens in Time) and what is next. */
@Composable
private fun GoalHistoryRows(on: PanelActions, g: DayFocus.Goal, h: DayFocus.Goal.History, target: Double?) {
    Column(Modifier.fillMaxWidth().padding(bottom = 8.dp)) {
        val top = maxOf(target ?: 0.0, h.weeks.maxOfOrNull { it.hours } ?: 0.0, 0.0001)
        for (w in h.weeks) {
            key(w.from) {
                Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 14.dp, top = 3.dp, bottom = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(if (w.current) "Last 7 days" else "${w.from.takeLast(5)} – ${w.to.takeLast(5)}", Modifier.width(98.dp), style = Type.bodySmall, color = if (w.current) Txt else Mute)
                    Box(Modifier.weight(1f).height(6.dp).background(Edge, Round.pill)) {
                        Box(Modifier.fillMaxWidth((w.hours / top).toFloat().coerceIn(0f, 1f)).fillMaxHeight().background(if (w.current) Or else Or.copy(alpha = 0.55f), Round.pill))
                    }
                    Text(hoursLabel(w.hours), Modifier.width(64.dp).padding(start = 8.dp), style = Type.bodySmall, color = if (w.hours > 0) Txt else Dim)
                }
            }
        }
        h.lastProgress?.let { Fact("Last progress: ${it.what}, ${it.on}", open = { on.openLor("/goals?id=${it.onId}", Tap.CARD) }) }
        Fact(h.nextAction?.let { n -> "Next: ${n.text}" + (n.project?.let { p -> " ($p)" } ?: "") } ?: "No next action yet", color = if (h.nextAction != null) Or else Dim,
            open = h.nextAction?.let { n -> { on.openLor("/goals?id=${n.taskId ?: n.projectId ?: g.id}", Tap.CARD) } })
        if (h.contributors.isNotEmpty() || h.otherHours > 0) {
            Caption("From · 4 weeks")
            for (c in h.contributors) key(c.id) { Fact(c.title, "${hoursLabel(c.hours)} · ${hoursLabel(c.weekHours)} this week", open = { on.openLor("/goals?id=${c.id}", Tap.CARD) }) }
            if (h.otherHours > 0) Fact("Under no project", hoursLabel(h.otherHours), color = Mute)
        }
        if (h.sessions.isNotEmpty()) {
            Caption("Sessions")
            for (s in h.sessions) key(s.href) { Fact(listOfNotNull(s.intent, s.note).joinToString(" · "), s.time, open = { on.openLor(s.href, Tap.CARD) }) }
        }
        if (h.completed.isNotEmpty()) {
            Caption("Done")
            for (c in h.completed) key(c.id + c.at) { Fact(c.title, color = Mute) }
        }
    }
}

/** 28 days in one line: filled when logged, a cyan tick under a day a sensor saw (shown only, never counted). */
@Composable
private fun DayStrip(days: List<DayFocus.Habit.Day>) {
    Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 14.dp, top = 2.dp, bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        for (d in days) {
            Column(Modifier.weight(1f)) {
                Box(Modifier.fillMaxWidth().height(9.dp).background(if (d.logged > 0) Or else Edge, Round.pill))
                Spacer(Modifier.height(2.dp))
                Box(Modifier.fillMaxWidth().height(2.dp).background(if (d.sensed != null) Cy else androidx.compose.ui.graphics.Color.Transparent))
            }
        }
    }
}

@Composable
internal fun HabitCard(lor: LorUi, on: PanelActions, focus: DayFocus, full: Boolean) {
    var expanded by remember { mutableStateOf(false) }
    var open by remember { mutableStateOf(emptySet<String>()) }
    SectionCard("Habits", "Today") {
        if (focus.habits.isEmpty()) Unseen("No active habits.")
        val rows = focus.habits
        for (h in rows.take(if (full || expanded) Int.MAX_VALUE else 3)) {
            val x = h.history
            val detail = (x?.progress?.label?.let { listOf(it) } ?: listOfNotNull(if (h.today > 0) "${h.today} today" else null,
                if (h.logged > 0) "${h.logged} logged in 7 days" else null, h.cadence)).joinToString(" · ").ifBlank { "No logs in 7 days" }
            val shown = h.id in open
            key(h.id) {
                FocusRow(h.title, listOfNotNull(detail, h.evidence).joinToString("\n"), {
                    if (full && x != null) open = if (shown) open - h.id else open + h.id else on.openLor("/goals?id=${h.id}", Tap.CARD)
                }, anchor = "habit:${h.id}") {
                    Pill(if (h.today > 0) "Log again" else "Did it", enabled = h.id !in lor.busy) { on.habit(h.id) }
                }
                if (x != null && full) DayStrip(x.days)
                if (shown && x != null) HabitFixes(lor, on, h, x)
                lor.failures[h.id]?.let { Text(it, Modifier.padding(horizontal = 18.dp), style = Type.bodySmall, color = Bad) }
            }
        }
        if (!full && rows.size > 3) Link(if (expanded) "Show fewer" else "All ${rows.size} habits") { expanded = !expanded }
    }
}

/** Today and yesterday, each with its logs and what a sensor saw, and a log added or taken back. */
@Composable
private fun HabitFixes(lor: LorUi, on: PanelActions, h: DayFocus.Habit, x: DayFocus.Habit.History) {
    val today = x.days.lastOrNull() ?: return
    val yesterday = x.days.getOrNull(x.days.size - 2)
    Column(Modifier.fillMaxWidth().padding(bottom = 6.dp)) {
        for (w in x.weeks) key(w.from) {
            Fact(if (w.current) "Last 7 days" else "${w.from.takeLast(5)} – ${w.to.takeLast(5)}", "${w.done} of ${w.of}${if (x.horizon == "day") " days" else ""}", color = Mute)
        }
        for (d in listOfNotNull(yesterday, today)) {
            key(d.date) {
                Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 12.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("${HabitDays.dayName(d.date, today.date, yesterday?.date)} · ${if (d.logged > 0) "${d.logged} logged" else "not logged"}", style = Type.bodySmall, color = Txt)
                        d.sensed?.let { Text("Sensed $it, not counted", style = Type.bodySmall, color = Cy) }
                    }
                    if (d.date != today.date) Box(Modifier.labAnchor("habit-log:${d.date}")) { Pill("Log", enabled = h.id !in lor.busy, chip = true) { on.habitDay(h.id, d.date, false) } }
                    if (d.logged > 0) {
                        Spacer(Modifier.width(6.dp))
                        Pill("Remove", enabled = h.id !in lor.busy, chip = true) { on.habitDay(h.id, d.date, true) }
                    }
                }
            }
        }
    }
}

@Composable
internal fun RecentCard(lor: LorUi, on: PanelActions, home: LorHome, full: Boolean, navigate: ((DayPage) -> Unit)? = null) {
    val focus = home.focus ?: return
    SectionCard(if (full) "Time today" else "Recent activity", "${minutesLabel(focus.counted / 60)} counted") {
        if (focus.recent.isEmpty()) Unseen("No counted time yet.")
        for (s in focus.recent.take(if (full) 12 else 2)) {
            val from = LocalClock.time(Instant.parse(s.start), home.zone)
            val to = LocalClock.time(Instant.parse(s.end), home.zone)
            key(s.id) {
                FocusRow(s.title, listOfNotNull("$from – $to", s.note?.takeIf { it != s.title }).joinToString(" · "),
                    { on.openLor("/?view=time&block=${s.id}", Tap.CARD) }) {
                    StartHere(lor, on, s.intent, s.note, again = true)
                }
            }
        }
        Link(if (navigate == null) "Review and edit time" else "All sessions") {
            if (navigate != null) navigate(DayPage.TIME) else on.openLor("/?view=time", Tap.CARD)
        }
    }
}
