package com.spadaval.lor.lor

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.spadaval.lor.agent.LorUi
import com.spadaval.lor.agent.PanelActions
import com.spadaval.lor.agent.Tap
import com.spadaval.lor.lab.labAnchor
import com.spadaval.lor.ui.*
import kotlin.math.roundToInt
import kotlin.time.Instant
import com.spadaval.lor.home.MyDay
import com.spadaval.lor.home.pinnedFirst

enum class DayPage { TODAY, ASSISTANT, TIME, GOALS }

internal fun minutesLabel(minutes: Int): String = when {
    minutes < 60 -> "${minutes}m"
    minutes % 60 == 0 -> "${minutes / 60}h"
    else -> "${minutes / 60}h ${minutes % 60}m"
}

@Composable
internal fun StartHere(lor: LorUi, on: PanelActions, id: String?, note: String? = null, again: Boolean = false, shortcutTitle: String? = null) {
    val running = lor.home?.day?.running
    if (running != null && running.matches(id, note)) {
        Text(if (running.paused) "Paused" else "Running", style = Type.bodySmall, color = Or)
        return
    }
    var failure by remember(id, note) { mutableStateOf<String?>(null) }
    Column(Modifier.widthIn(max = 106.dp)) {
        val enabled = LorUi.TIMER !in lor.busy
        val start = {
            failure = null
            on.timer("start", id, note?.take(200)) { failure = it }
        }
        // The timer picker owns the primary Start. Never abbreviate a switch away from a live timer.
        if (running == null && shortcutTitle != null) TimerShortcut(shortcutTitle, enabled, start)
        else Pill(if (running != null) "Switch" else if (again) "Restart" else "Start", enabled = enabled, onClick = start)
        failure?.let { Text(it, style = Type.bodySmall, color = Bad) }
    }
}

/** A quiet play button. Its full 48 dp target is separate from the row that opens the item. */
@Composable
private fun TimerShortcut(title: String, enabled: Boolean, start: () -> Unit) {
    val color = if (enabled) Mute else Dim
    Canvas(
        Modifier.size(48.dp)
            .clickable(enabled = enabled, role = Role.Button, onClick = start)
            .semantics { contentDescription = "Start timer for $title" }
            .padding(14.dp),
    ) {
        val w = size.width
        val play = Path().apply {
            moveTo(w * 0.23f, w * 0.1f)
            lineTo(w * 0.89f, w * 0.5f)
            lineTo(w * 0.23f, w * 0.9f)
            close()
        }
        drawPath(play, color, style = Stroke(1.8.dp.toPx(), join = StrokeJoin.Round))
    }
}

@Composable
private fun FocusRow(title: String, detail: String, open: () -> Unit, progress: Float? = null, anchor: String? = null, selected: Boolean = false, action: @Composable () -> Unit) {
    Row(
        Modifier.fillMaxWidth().then(if (selected) Modifier.padding(horizontal = 6.dp).selection() else Modifier)
            .padding(start = if (selected) 12.dp else 18.dp, end = if (selected) 6.dp else 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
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

/**
 * How My Day is arranged ([MyDay], from `layout.json`) and how to change it: [edit] writes a change
 * with what the Undo bar says, or is null where nothing can write the file (the lab's app pages).
 */
class DayArrangement(val myDay: MyDay = MyDay(), val edit: ((say: String, change: (MyDay) -> MyDay) -> Unit)? = null)

/**
 * The goal or habit open on Goals, as "goal:<id>" or "habit:<id>", and how to choose another (null
 * closes it). The app keeps it through a fold: on the cover it opens in place, on the inner screen
 * beside the list (lor-iwab).
 */
class Chosen(val key: String? = null, val choose: (String?) -> Unit = {}) {
    fun toggle(k: String) = choose(if (key == k) null else k)
}

/** A goal's line: its last 7 days, against its target when it has one. */
internal fun goalDetail(g: DayFocus.Goal): String {
    val target = g.target?.takeIf { it > 0 }
    val spent = if (g.hours > 0) minutesLabel((g.hours * 60).roundToInt()) else "No time logged"
    return spent + (target?.let { " / " + minutesLabel((it * 60).roundToInt()) } ?: "")
}

/** A goal's row: [goalDetail], its bar when it has a target and time, and Start, Switch or Running. */
@Composable
internal fun GoalRow(lor: LorUi, on: PanelActions, g: DayFocus.Goal, pinned: Boolean = false, shortcut: Boolean = false, selected: Boolean = false, extra: String = "", open: () -> Unit = { on.openLor("/goals?id=${g.id}", Tap.CARD) }) {
    val target = g.target?.takeIf { it > 0 }
    FocusRow(g.title, (if (pinned) "Pinned · " else "") + goalDetail(g) + extra, open, target?.takeIf { g.hours > 0 }?.let { (g.hours / it).toFloat() }, anchor = "goal:${g.id}", selected = selected) {
        StartHere(lor, on, g.id, shortcutTitle = g.title.takeIf { shortcut })
    }
}

/** A habit's line: its progress, or today's and the week's logs and its cadence, then what a sensor saw. */
internal fun habitDetail(h: DayFocus.Habit): String {
    val x = h.history
    val detail = (x?.progress?.label?.let { listOf(it) } ?: listOfNotNull(if (h.today > 0) "${h.today} today" else null,
        if (h.logged > 0) "${h.logged} logged in 7 days" else null, h.cadence)).joinToString(" · ").ifBlank { "No logs in 7 days" }
    return listOfNotNull(detail, h.evidence).joinToString("\n")
}

/** A habit's row: [habitDetail] and Did it or Log again; with [strip], its 28 days under it. */
@Composable
internal fun HabitRow(lor: LorUi, on: PanelActions, h: DayFocus.Habit, pinned: Boolean = false, selected: Boolean = false, strip: Boolean = false, open: () -> Unit = { on.openLor("/goals?id=${h.id}", Tap.CARD) }) {
    FocusRow(h.title, (if (pinned) "Pinned · " else "") + habitDetail(h), open, anchor = "habit:${h.id}", selected = selected) {
        Pill(if (h.today > 0) "Log again" else "Did it", enabled = h.id !in lor.busy) { on.habit(h.id) }
    }
    if (strip) h.history?.let { DayStrip(it.days) }
    lor.failures[h.id]?.let { Text(it, Modifier.padding(horizontal = 18.dp), style = Type.bodySmall, color = Bad) }
}

/**
 * Goals. On My Day ([full] false) the goals pinned to it first, then the first of the rest to three
 * (lor-iwab); a tap goes to Goals. On Goals every goal, each opening to its four weeks: in place, or
 * beside the list when [beside] (the inner screen), as [chosen] says.
 */
@Composable
internal fun GoalCard(lor: LorUi, on: PanelActions, focus: DayFocus, full: Boolean, navigate: ((DayPage) -> Unit)?, day: DayArrangement = DayArrangement(), chosen: Chosen = Chosen(), beside: Boolean = false) {
    val pins = day.myDay.goals
    SectionCard("Goals", "Last 7 days") {
        if (focus.goals.isEmpty()) Unseen("No active goals.")
        val rows = if (full) focus.goals else pinnedFirst(focus.goals, pins, 3) { it.id }
        for (g in rows) {
            val key = "goal:${g.id}"
            val open = chosen.key == key
            val weeks = g.history?.weeks?.takeIf { full && !beside }?.joinToString(" · ", prefix = "\n4 weeks: ") { hoursLabel(it.hours) } ?: ""
            key(g.id) {
                GoalRow(lor, on, g, pinned = g.id in pins, shortcut = !full, selected = beside && open, extra = weeks, open = {
                    if (full && g.history != null) chosen.toggle(key) else on.openLor("/goals?id=${g.id}", Tap.CARD)
                })
                if (open && full && !beside) GoalDetail(on, g, day)
            }
        }
        if (full) StalePins("goal", pins, focus.goals.map { it.id }, day) { m, id -> m.pinGoal(id, false) }
        Link(if (full) "Manage goals" else "All goals") {
            if (!full && navigate != null) navigate(DayPage.GOALS) else on.openLor("/goals", Tap.CARD)
        }
        // The weekly review (lor-0j7o) is the dashboard's, read when opened; the phone opens it in the browser.
        if (full) Link("Weekly review") { on.openLor("/review", Tap.CARD) }
    }
}

/** A goal opened on Goals: its four weeks, where the hours came from, sessions and next, and Pin or Unpin from My Day. */
@Composable
internal fun GoalDetail(on: PanelActions, g: DayFocus.Goal, day: DayArrangement) {
    g.history?.let { GoalHistoryRows(on, g, it, g.target?.takeIf { t -> t > 0 }) }
    PinChip(g.id in day.myDay.goals, g.title, day) { m, pin -> m.pinGoal(g.id, pin) }
}

/** A habit opened on Goals: its 28 days, its weeks, today's and yesterday's logs, and Pin or Unpin. */
@Composable
internal fun HabitDetail(lor: LorUi, on: PanelActions, h: DayFocus.Habit, day: DayArrangement) {
    h.history?.let { HabitFixes(lor, on, h, it) }
    PinChip(h.id in day.myDay.habits, h.title, day) { m, pin -> m.pinHabit(h.id, pin) }
}

/** Pin to My Day, or Unpin, as one chip; nothing where the file can't be written. */
@Composable
private fun PinChip(pinned: Boolean, title: String, day: DayArrangement, change: (MyDay, Boolean) -> MyDay) {
    val edit = day.edit ?: return
    Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 12.dp, top = 4.dp, bottom = 8.dp)) {
        Box(Modifier.labAnchor(if (pinned) "unpin" else "pin")) { Pill(if (pinned) "Unpin from My Day" else "Pin to My Day", chip = true) {
            edit(if (pinned) "$title is off My Day." else "$title is pinned to My Day.") { change(it, !pinned) }
        } }
    }
}

/** Pins naming nothing LoR lists any more ([ids] are those it does): how many, and Unpin them. Nothing with none. */
@Composable
private fun StalePins(kind: String, pins: List<String>, ids: List<String>, day: DayArrangement, unpin: (MyDay, String) -> MyDay) {
    val gone = pins.filter { it !in ids }
    if (gone.isEmpty()) return
    val n = if (gone.size == 1) "1 pinned $kind is" else "${gone.size} pinned ${kind}s are"
    Fact("$n no longer active.", color = Mute)
    day.edit?.let { edit -> Link("Unpin ${if (gone.size == 1) "it" else "them"}") { edit("Unpinned from My Day.") { m -> gone.fold(m, unpin) } } }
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
internal fun DayStrip(days: List<DayFocus.Habit.Day>) {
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

/**
 * Habits. On My Day the pinned ones first, then the first of the rest to three, which "All N
 * habits" opens to the full list. On Goals every habit with its 28 days, each opening as a goal does.
 */
@Composable
internal fun HabitCard(lor: LorUi, on: PanelActions, focus: DayFocus, full: Boolean, day: DayArrangement = DayArrangement(), chosen: Chosen = Chosen(), beside: Boolean = false) {
    var expanded by remember { mutableStateOf(false) }
    val pins = day.myDay.habits
    SectionCard("Habits", "Today") {
        if (focus.habits.isEmpty()) Unseen("No active habits.")
        val rows = when {
            full -> focus.habits
            expanded -> pinnedFirst(focus.habits, pins, Int.MAX_VALUE) { it.id }
            else -> pinnedFirst(focus.habits, pins, 3) { it.id }
        }
        for (h in rows) {
            val key = "habit:${h.id}"
            val open = chosen.key == key
            key(h.id) {
                HabitRow(lor, on, h, pinned = h.id in pins, selected = beside && open, strip = full, open = {
                    if (full && h.history != null) chosen.toggle(key) else on.openLor("/goals?id=${h.id}", Tap.CARD)
                })
                if (open && full && !beside) HabitDetail(lor, on, h, day)
            }
        }
        if (full) StalePins("habit", pins, focus.habits.map { it.id }, day) { m, id -> m.pinHabit(id, false) }
        val shownAtRest = pinnedFirst(focus.habits, pins, 3) { it.id }.size
        if (!full && focus.habits.size > shownAtRest) Link(if (expanded) "Show fewer" else "All ${focus.habits.size} habits") { expanded = !expanded }
    }
}

/**
 * The inner screen's detail beside Goals' list (lor-iwab): the goal or habit [chosen] names, or a
 * line saying to choose one. A chosen id LoR no longer lists says so.
 */
@Composable
internal fun ChosenDetail(lor: LorUi, on: PanelActions, focus: DayFocus, chosen: Chosen, day: DayArrangement) {
    val key = chosen.key
    val g = focus.goals.firstOrNull { "goal:${it.id}" == key }
    val h = focus.habits.firstOrNull { "habit:${it.id}" == key }
    when {
        g != null -> SectionCard(g.title, goalDetail(g)) { GoalDetail(on, g, day) }
        h != null -> SectionCard(h.title, h.history?.progress?.label) {
            h.history?.let { DayStrip(it.days) }
            HabitDetail(lor, on, h, day)
        }
        else -> SectionCard("Details") {
            Unseen(if (key == null) "Choose a goal or habit to see its four weeks." else "That one isn't among LoR's active goals and habits any more.")
        }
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
