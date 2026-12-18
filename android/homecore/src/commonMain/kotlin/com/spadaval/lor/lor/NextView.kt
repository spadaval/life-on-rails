package com.spadaval.lor.lor

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.spadaval.lor.agent.LorUi
import com.spadaval.lor.agent.PanelActions
import com.spadaval.lor.agent.Tap
import com.spadaval.lor.lab.labAnchor
import com.spadaval.lor.ui.BodyText
import com.spadaval.lor.ui.Cy
import com.spadaval.lor.ui.Dim
import com.spadaval.lor.ui.LocalClock
import com.spadaval.lor.ui.Mute
import com.spadaval.lor.ui.Or
import com.spadaval.lor.ui.SectionCard
import com.spadaval.lor.ui.SmallText
import com.spadaval.lor.ui.Txt
import com.spadaval.lor.ui.Type
import com.spadaval.lor.ui.Unseen
import kotlin.math.roundToInt
import kotlin.time.Instant

/*
 * What Today and My Day offer for the next free stretch, and what they keep beside a timer running on a
 * project or a task (lor-4s3y), as the web's Today draws them. The server picks and explains
 * (`src/server/nextAction.ts`); these only draw. Start and Switch go through the timer as every row's do.
 */

/** One thing for the next free stretch: why, its length as known, and another thing or a break. Nothing while a timer runs. */
@Composable
internal fun NextCard(lor: LorUi, on: PanelActions, home: LorHome) {
    val s = home.focus?.suggestion ?: return
    if (home.day.running != null) return
    val st = s.stretch
    val right = when {
        st == null -> null
        st.startsNow -> "Free now · ${minutesLabel(st.minutes)}, until ${clock(st.end, home.zone)}"
        else -> "Free ${clock(st.start, home.zone)}–${clock(st.end, home.zone)}"
    }
    SectionCard("Suggestion", right, Modifier.labAnchor("next-up")) {
        val pick = s.pick
        if (pick == null) Unseen(s.note ?: "Nothing to suggest.")
        else PickRow(lor, on, pick, primary = true)
        s.alternative?.let { Caption("Or"); PickRow(lor, on, it, primary = false) }
        s.rest?.let { r ->
            if (s.alternative == null) Caption("Or")
            Text("Take a ${minutesLabel(r.minutes)} break · ${r.reason}", Modifier.padding(start = 20.dp, end = 14.dp, top = 2.dp, bottom = 8.dp), style = SmallText)
        }
    }
}

@Composable
private fun PickRow(lor: LorUi, on: PanelActions, p: DayFocus.Suggestion.Pick, primary: Boolean) {
    Row(Modifier.fillMaxWidth().padding(start = 18.dp, end = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).labAnchor("pick:${p.intentId}").clickable { on.openLor("/goals?id=${p.openId}", Tap.CARD) }.padding(vertical = 8.dp, horizontal = 2.dp)) {
            Text(p.title, style = if (primary) BodyText else Type.button, maxLines = 2, overflow = TextOverflow.Ellipsis)
            val where = if (p.kind == "project") p.project?.let { "Next step on ${it.title}" } else p.project?.title
            Text(listOfNotNull(where, p.lengthLine).joinToString(" · "), style = Type.bodySmall)
            Text(p.reason, style = Type.bodySmall, color = if (primary) Txt else Mute)
        }
        Spacer(Modifier.width(12.dp))
        Box(Modifier.labAnchor("start-pick:${p.intentId}")) {
            StartHere(lor, on, p.intentId, shortcutTitle = p.title)
        }
    }
}

@Composable
private fun Caption(text: String) {
    Text(text.uppercase(), Modifier.padding(start = 20.dp, top = 6.dp), style = Type.bodySmall, color = Dim)
}

private fun clock(iso: String, zone: String) = LocalClock.time(Instant.parse(iso), zone)

/** Seconds as "1h 40m". */
private fun spent(seconds: Int) = minutesLabel((seconds / 60.0).roundToInt())

/** A project can return a delegated next step, or a task outside its capped open list.
 * Only offer a timer when we can establish ownership. Written steps without a task are personal context. */
internal fun DayFocus.Context.personalNext(lor: LorUi): DayFocus.Context.Step? {
    val id = nextStep?.taskId ?: return nextStep
    if (lor.home?.agentQueue.orEmpty().any { it.id == id }) return null
    val task = lor.tasks.value?.tasks?.find { it.id == id }
    val projectTask = open.find { it.id == id }
    if (task?.agent == true || projectTask?.agent == true) return null
    return nextStep.takeIf { task != null || projectTask != null }
}

/** Keep project time, notes and a personal next step in the day. Reveal other work only on demand. */
@Composable
internal fun ContextCard(lor: LorUi, on: PanelActions, home: LorHome, wide: Boolean) {
    val c = home.focus?.context ?: return
    if (home.day.running == null) return
    val name = c.project?.title ?: c.task?.title ?: return
    val time = (if (c.todaySeconds > 0) "${spent(c.todaySeconds)} today before this" else "Nothing earlier today") +
        " · " + (if (c.weekHours > 0) "${hoursLabel(c.weekHours)} in 7 days" else "nothing in 7 days")
    SectionCard(if (c.project != null) "On this project" else "On this task", null, Modifier.labAnchor("on-project")) {
        Text(name, Modifier.padding(horizontal = 20.dp).clickable { on.openLor("/goals?id=${c.project?.id ?: c.intentId}", Tap.CARD) }, style = BodyText, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Text(time, Modifier.padding(start = 20.dp, end = 14.dp, top = 2.dp), style = SmallText)
        var expanded by remember(c.intentId) { mutableStateOf(false) }
        val next = c.personalNext(lor)
        val hasDetails = c.openCount > 0 || c.open.isNotEmpty() || c.threads.isNotEmpty() || next != c.nextStep
        if (hasDetails) Box(Modifier.labAnchor("project-details")) {
            Link(if (expanded) "Hide project details" else "Show project details") { expanded = !expanded }
        }
        if (wide && expanded) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Column(Modifier.weight(1f)) { Facts(lor, on, c, next) }
                Column(Modifier.weight(1f)) { Work(on, c, next) }
            }
        } else {
            Facts(lor, on, c, next)
            if (expanded) Work(on, c, next)
        }
    }
}

@Composable
private fun ColumnScope.Facts(lor: LorUi, on: PanelActions, c: DayFocus.Context, next: DayFocus.Context.Step?) {
    Line("Last change", c.lastChange?.text ?: "None recorded yet", if (c.lastChange != null) Txt else Dim)
    if (next != null) Row(Modifier.fillMaxWidth().padding(end = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).then(if (next.taskId != null) Modifier.clickable { on.openLor("/goals?id=${next.taskId}", Tap.CARD) } else Modifier)) {
            Line("Next", next.text, Or)
        }
        if (next.taskId != null) StartHere(lor, on, next.taskId)
    }
    c.notes.project?.let { Line("Notes", it) }
    if (c.notes.outcome != null || c.notes.page != null) {
        Column(Modifier.then(c.notes.page?.let { p -> Modifier.clickable { on.openLor("/notes?slug=$p", Tap.CARD) } } ?: Modifier)) {
            Line("Page", listOfNotNull(c.notes.outcome, c.notes.page?.let { "Open page" }).joinToString(" · "))
        }
    }
    c.notes.description?.let { Line("This task", it) }
}

@Composable
private fun ColumnScope.Work(on: PanelActions, c: DayFocus.Context, next: DayFocus.Context.Step?) {
    // The open list is capped. Keep a link to a step outside it, without assuming who owns it.
    val step = c.nextStep
    if (next == null && step?.taskId != null && c.open.none { it.id == step.taskId }) {
        Link(step.text) { on.openLor("/goals?id=${step.taskId}", Tap.CARD) }
    }
    Text("OPEN WORK · ${c.openCount}", Modifier.padding(start = 20.dp, top = 8.dp), style = Type.bodySmall, color = Cy)
    if (c.open.isEmpty()) Text("Nothing open under it.", Modifier.padding(start = 20.dp, top = 2.dp), style = SmallText)
    for (o in c.open) key(o.id) {
        val marks = listOfNotNull("running".takeIf { o.id == c.task?.id }, "with the agent".takeIf { o.agent }, "waiting".takeIf { o.waiting })
        Text(
            o.title + if (marks.isEmpty()) "" else "  · ${marks.joinToString(" · ")}",
            Modifier.fillMaxWidth().clickable { on.openLor("/goals?id=${o.id}", Tap.CARD) }.padding(start = 20.dp, end = 14.dp, top = 5.dp, bottom = 5.dp),
            style = Type.bodySmall, color = if (o.id == c.task?.id) Or else Txt, maxLines = 2, overflow = TextOverflow.Ellipsis,
        )
    }
    val more = c.openCount - c.open.size
    if (more > 0) Link("$more more") { on.openLor("/goals?id=${c.project?.id ?: c.intentId}", Tap.CARD) }
    if (c.threads.isNotEmpty()) {
        Text("THREADS", Modifier.padding(start = 20.dp, top = 8.dp), style = Type.bodySmall, color = Cy)
        for (t in c.threads) key(t.id) {
            Text("${t.label} · in T3", Modifier.fillMaxWidth().labAnchor("thread:${t.id}").clickable { on.openThread(t.id, Tap.CARD) }.padding(start = 20.dp, end = 14.dp, top = 6.dp, bottom = 6.dp),
                style = Type.bodySmall, color = Cy, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun Line(label: String, text: String, color: androidx.compose.ui.graphics.Color = Txt) {
    Column(Modifier.fillMaxWidth().padding(start = 20.dp, end = 14.dp, top = 6.dp)) {
        Text(label.uppercase(), style = Type.bodySmall, color = Dim)
        Text(text, style = Type.bodySmall, color = color, maxLines = 4, overflow = TextOverflow.Ellipsis)
    }
}
