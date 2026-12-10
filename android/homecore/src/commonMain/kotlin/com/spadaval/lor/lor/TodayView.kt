package com.spadaval.lor.lor

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.spadaval.lor.agent.Gates
import com.spadaval.lor.agent.LorUi
import com.spadaval.lor.agent.PanelActions
import com.spadaval.lor.agent.QueueCard
import com.spadaval.lor.agent.ServiceState
import com.spadaval.lor.agent.Tap
import com.spadaval.lor.agent.TaskWrite
import com.spadaval.lor.lab.labAnchor
import com.spadaval.lor.ui.Bad
import com.spadaval.lor.ui.BodyText
import com.spadaval.lor.ui.Dim
import com.spadaval.lor.ui.Failed
import com.spadaval.lor.ui.Frame
import com.spadaval.lor.ui.LocalClock
import com.spadaval.lor.ui.ManualTimerControls
import com.spadaval.lor.ui.MenuItem
import com.spadaval.lor.ui.Mute
import com.spadaval.lor.ui.Or
import com.spadaval.lor.ui.Pill
import com.spadaval.lor.ui.Raised
import com.spadaval.lor.ui.Round
import com.spadaval.lor.ui.SectionCard
import com.spadaval.lor.ui.SectionHeader
import com.spadaval.lor.ui.SmallText
import com.spadaval.lor.ui.Txt
import com.spadaval.lor.ui.Type
import com.spadaval.lor.ui.Unreachable
import com.spadaval.lor.ui.Unseen
import kotlin.time.Duration

/*
 * Today, and a flag's card: My Day's own (lor-r36x), also drawn by Home's `today` and `needs-you`
 * blocks. The day as an arc, what is next, the events still ahead, and the timer with its controls.
 */

/**
 * My Day's Today card, from a reply that was read: what the page shows once its gate is open, so it
 * says nothing about LoR being reachable. [wide] lays the day and the timer beside what is next and
 * the events, for the inner screen.
 */
@Composable
internal fun TodayCard(lor: LorUi, on: PanelActions, home: LorHome, wide: Boolean) {
    SectionCard("Today", LocalClock.day(home.now, home.zone)) {
        if (wide) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Column(Modifier.weight(1f)) {
                    DayArc(home)
                    Timer(lor, on, home)
                }
                Column(Modifier.weight(1f)) {
                    Next(home, top = 0.dp)
                    Events(home)
                }
            }
        } else {
            DayArc(home)
            Next(home)
            Events(home)
            Timer(lor, on, home)
        }
    }
}

/**
 * The `today` block on Home, which stands alone in a stack with no page around it: Today when LoR
 * was read, else one line saying where LoR stands, with Retry when trying again could help.
 */
@Composable
fun Today(lor: LorUi, on: PanelActions) {
    val home = lor.home
    val down = lor.state?.takeIf { it != ServiceState.Ready }
    SectionHeader("Today", LocalClock.day(home?.now ?: lor.now, home?.zone ?: lor.zone))
    if (home == null) {
        if (down == null) Unseen("Reading LoR…") else Unreachable(Gates.lorLine(down), lor.retrying, on.retry)
        return
    }
    DayArc(home)
    Next(home)
    Events(home)
    Timer(lor, on, home)
    if (down != null) Unreachable("${Gates.banner(home.now, lor.now)}. ${Gates.lorLine(down)}", lor.retrying, on.retry)
}

/** The one thing next, when LoR names one that isn't the running timer. */
@Composable
private fun Next(home: LorHome, top: androidx.compose.ui.unit.Dp = 12.dp) {
    val one = home.one?.takeUnless { it.isTimer } ?: return
    Column(Modifier.padding(start = 18.dp, end = 18.dp, top = top)) {
        Text("NEXT · ${one.kicker.uppercase()}", style = Type.label.copy(color = Or))
        Text(one.text, style = BodyText.copy(fontSize = 17.sp, lineHeight = 22.sp), modifier = Modifier.padding(top = 3.dp))
        one.why?.let { Text(it, style = SmallText, modifier = Modifier.padding(top = 2.dp)) }
    }
}

/** The next three events still ahead, each a time and a title. */
@Composable
private fun Events(home: LorHome) {
    val events = home.day.events.take(3)
    if (events.isEmpty()) return
    Column(Modifier.padding(start = 18.dp, end = 18.dp, top = 12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        events.forEach { e ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(LocalClock.time(e.start, home.zone), style = SmallText, modifier = Modifier.widthIn(min = 48.dp).padding(end = 8.dp))
                Text(e.title, style = BodyText, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

/**
 * The timer, as the web's timer card (lor-rz50): what is running and since when, on its own plate,
 * with Pause (Resume while paused) and Stop; with none, Start, whose menu offers "Untitled" (no
 * intent) and the intents timed most recently, read each time it opens. Each sends
 * `POST /device/timer` and shows what its reply says is running; no Undo, as on the web. Disabled
 * while a call is under way; a failure says why under them.
 */
@Composable
private fun Timer(lor: LorUi, on: PanelActions, home: LorHome) {
    val running = home.day.running
    val busy = LorUi.TIMER in lor.busy
    Column(
        Modifier
            .padding(start = 10.dp, end = 10.dp, top = 12.dp)
            .fillMaxWidth()
            .background(Raised, Round.small)
            .padding(start = 12.dp, end = 8.dp, top = 8.dp, bottom = 6.dp),
    ) {
        Text(
            when {
                running == null -> "No timer running"
                running.paused -> "Paused · ${running.title}"
                else -> "${running.title} · since ${LocalClock.time(running.start, home.zone)}"
            },
            style = BodyText.copy(color = if (running == null || running.paused) Mute else Txt),
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        ManualTimerControls(running?.paused, busy,
            pause = { on.timer(if (it) "pause" else "resume", null) },
            stop = { on.timer("stop", null) },
        ) { dismiss ->
            StartMenu(on) { intentId ->
                dismiss()
                if (intentId != null) on.timer("start", intentId.ifEmpty { null })
            }
        }
        lor.failures[LorUi.TIMER]?.let { Failed(it, Modifier.padding(top = 4.dp, bottom = 4.dp)) }
    }
}

/**
 * The Start menu: "Untitled" at once, then "Reading…" until the recent intents come, or why they
 * couldn't be read. [chosen] gets the intent's id, "" for Untitled, or null when the menu closes
 * with nothing chosen.
 */
@Composable
private fun StartMenu(on: PanelActions, chosen: (String?) -> Unit) {
    val recent = on.recentIntents()
    DropdownMenu(true, { chosen(null) }, containerColor = Raised, shape = Round.medium) {
        Box(Modifier.labAnchor("timer-untitled")) { MenuItem("Untitled") { chosen("") } }
        val intents = recent?.value
        when {
            recent == null -> Text("Reading…", style = SmallText, modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp))
            intents == null -> Text(recent.error.orEmpty(), style = SmallText, modifier = Modifier.widthIn(max = 260.dp).padding(horizontal = 12.dp, vertical = 10.dp))
            else -> intents.forEach { i -> MenuItem(i.title) { chosen(i.id) } }
        }
    }
}

/** The waking day as an arc, filled up to now. Drawn once per read of LoR; nothing animates. */
@Composable
private fun DayArc(home: LorHome) {
    val zone = home.zone
    val done = (1 - home.day.remainingFraction).toFloat().coerceIn(0f, 1f)
    val left = (home.day.wakeEnd - home.now).coerceAtLeast(Duration.ZERO)
    val minutes = left.inWholeMinutes
    val leftText = if (minutes >= 60) "${minutes / 60} h ${minutes % 60} m left" else "$minutes m left"
    Canvas(Modifier.fillMaxWidth().padding(horizontal = 18.dp).height(30.dp).semantics { contentDescription = "Day $leftText" }) {
        val a = Offset(4f, size.height - 3f)
        val c = Offset(size.width / 2, -size.height * 0.55f)
        val b = Offset(size.width - 4f, size.height - 3f)
        fun at(t: Float) = Offset(
            (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x,
            (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y,
        )
        val whole = Path().apply { moveTo(a.x, a.y); quadraticTo(c.x, c.y, b.x, b.y) }
        drawPath(whole, Frame, style = Stroke(2.dp.toPx()))
        val part = Path().apply {
            moveTo(a.x, a.y)
            for (i in 1..40) at(done * i / 40).let { lineTo(it.x, it.y) }
        }
        drawPath(part, Or, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round))
        drawCircle(Or, 4.dp.toPx(), at(done))
    }
    Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 2.dp)) {
        Text(LocalClock.time(home.day.wakeStart, zone), style = SmallText.copy(color = Dim))
        Text("now · $leftText", style = SmallText, modifier = Modifier.weight(1f).padding(horizontal = 8.dp), textAlign = TextAlign.Center)
        Text(LocalClock.time(home.day.wakeEnd, zone), style = SmallText.copy(color = Dim))
    }
}

/**
 * A LoR flag, the same card on My Day and in Home's `needs-you` block: its tile and its text open
 * the task in the dashboard; Done and Seen write to LoR (lor-rz50) as the web's Needs you does. Done
 * also clears the flag, which its Undo doesn't put back; Seen has no Undo (decision lor-dofd). A
 * Google task has no Done: it is done in Google Tasks. While a write is under way both are
 * disabled; when one fails, the card is back with the reason.
 */
@Composable
fun LorFlagCard(lor: LorUi, on: PanelActions, need: LorHome.Need) {
    val path = LorRows.taskPath(need.id)
    val busy = need.id in lor.busy
    val failure = lor.failures[need.id]
    QueueCard(
        tile = "LoR", tileColor = Raised, tileLabel = "Open in LoR", onTile = { on.openLor(path, Tap.ICON) },
        kind = "Flagged", kindColor = Or, where = "LoR", title = need.title, detail = failure ?: need.note,
        detailColor = if (failure != null) Bad else Mute,
        onText = { on.openLor(path, Tap.CARD) },
        anchor = "flag:${need.id}",
    ) {
        Pill("Seen", enabled = !busy) { on.task(need.id, need.title, TaskWrite.SEEN, "Seen: ${need.title}", null, null) }
        if (need.google) Text("Google Tasks", style = SmallText, modifier = Modifier.padding(horizontal = 4.dp))
        else Pill("Done", primary = true, enabled = !busy) {
            on.task(need.id, need.title, TaskWrite.DONE, "Done: ${need.title}. Undo reopens it, without the flag.", TaskWrite.REOPEN, null)
        }
    }
}
