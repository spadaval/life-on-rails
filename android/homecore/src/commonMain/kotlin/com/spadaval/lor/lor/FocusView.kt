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
    if (running != null && (if (note != null) running.title == note else id != null && running.intentId == id)) {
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
private fun FocusRow(title: String, detail: String, open: () -> Unit, progress: Float? = null, action: @Composable () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(start = 18.dp, end = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).clickable(onClick = open).padding(vertical = 9.dp, horizontal = 2.dp)) {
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

@Composable
internal fun GoalCard(lor: LorUi, on: PanelActions, focus: DayFocus, full: Boolean, navigate: ((DayPage) -> Unit)?) {
    SectionCard("Goals", "Last 7 days") {
        if (focus.goals.isEmpty()) Unseen("No active goals.")
        for (g in focus.goals.take(if (full) Int.MAX_VALUE else 3)) {
            val target = g.target?.takeIf { it > 0 }
            val spent = if (g.hours > 0) minutesLabel((g.hours * 60).roundToInt()) else "No time logged"
            val detail = spent + (target?.let { " / " + minutesLabel((it * 60).roundToInt()) } ?: "")
            key(g.id) {
                FocusRow(g.title, detail, { on.openLor("/goals?id=${g.id}", Tap.CARD) },
                    target?.takeIf { g.hours > 0 }?.let { (g.hours / it).toFloat() }) {
                    StartHere(lor, on, g.id)
                }
            }
        }
        Link(if (full) "Manage goals" else "All goals") {
            if (!full && navigate != null) navigate(DayPage.GOALS) else on.openLor("/goals", Tap.CARD)
        }
    }
}

@Composable
internal fun HabitCard(lor: LorUi, on: PanelActions, focus: DayFocus, full: Boolean) {
    var expanded by remember { mutableStateOf(false) }
    SectionCard("Habits", "Today") {
        if (focus.habits.isEmpty()) Unseen("No active habits.")
        val rows = focus.habits
        for (h in rows.take(if (full || expanded) Int.MAX_VALUE else 3)) {
            val detail = listOfNotNull(if (h.today > 0) "${h.today} today" else null,
                if (h.logged > 0) "${h.logged} logged in 7 days" else null, h.cadence).joinToString(" · ").ifBlank { "No logs in 7 days" }
            key(h.id) {
                FocusRow(h.title, listOfNotNull(detail, h.evidence).joinToString("\n"), { on.openLor("/goals?id=${h.id}", Tap.CARD) }) {
                    Pill(if (h.today > 0) "Log again" else "Did it", enabled = h.id !in lor.busy) { on.habit(h.id) }
                }
                lor.failures[h.id]?.let { Text(it, Modifier.padding(horizontal = 18.dp), style = Type.bodySmall, color = Bad) }
            }
        }
        if (!full && rows.size > 3) Link(if (expanded) "Show fewer" else "All ${rows.size} habits") { expanded = !expanded }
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
