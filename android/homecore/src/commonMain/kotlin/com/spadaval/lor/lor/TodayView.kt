package com.spadaval.lor.lor

import com.spadaval.lor.lab.labAnchor
import com.spadaval.lor.quicksend.CaptureMode
import com.spadaval.lor.ui.StateFill
import com.spadaval.lor.ui.panel
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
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
import com.spadaval.lor.ui.Bad
import com.spadaval.lor.ui.BodyText
import com.spadaval.lor.ui.Dim
import com.spadaval.lor.ui.Frame
import com.spadaval.lor.ui.LocalClock
import com.spadaval.lor.ui.Mute
import com.spadaval.lor.ui.Or
import com.spadaval.lor.ui.Pill
import com.spadaval.lor.ui.Raised
import com.spadaval.lor.ui.Round
import com.spadaval.lor.ui.SectionCard
import com.spadaval.lor.ui.SectionHeader
import com.spadaval.lor.ui.SmallText
import com.spadaval.lor.ui.TimerInPage
import com.spadaval.lor.agent.timerActions
import androidx.compose.runtime.remember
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
internal fun TodayCard(lor: LorUi, on: PanelActions, home: LorHome, wide: Boolean, showInbox: Boolean) {
    Column(Modifier.padding(horizontal = 10.dp, vertical = 6.dp).fillMaxWidth().panel(StateFill).padding(bottom = 10.dp)) {
        Row(Modifier.fillMaxWidth().padding(start = 18.dp, end = 12.dp, top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(LocalClock.day(home.now, home.zone).uppercase(), style = Type.title, color = Txt)
                home.focus?.let { Text("${minutesLabel(it.counted / 60)} counted", style = SmallText) }
            }
            // The app already has an Assistant tab. On the launcher keep the inbox one tap away,
            // even before Assistant has loaded, without previewing private text or queue entries.
            if (showInbox) {
                Box(Modifier.padding(end = 6.dp).labAnchor("my-day-assistant")) {
                    Pill(if (lor.unreadMessages > 0) "Inbox (${lor.unreadMessages})" else "Inbox", onClick = on.openAssistant)
                }
            }
            Box(Modifier.labAnchor("capture")) { Pill("+ Capture") { on.capture(CaptureMode.TASK) } }
        }
        if (wide) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Column(Modifier.weight(1f)) { Timer(lor, on) }
                Column(Modifier.weight(1f)) { Agenda(lor, on, home) }
            }
        } else {
            Timer(lor, on)
            Agenda(lor, on, home)
        }
    }
}

@Composable
private fun Agenda(lor: LorUi, on: PanelActions, home: LorHome) {
    val event = home.day.events.firstOrNull()
    if (event == null) {
        if (home.one == null || home.one.isTimer) {
            Text("No more events today", Modifier.padding(start = 18.dp, top = 10.dp), style = SmallText)
        } else Next(home)
        return
    }
    val minutes = (event.start - home.now).inWholeMinutes
    val whenText = if (event.start <= home.now) "CALENDAR · NOW" else "CALENDAR · IN " + minutesLabel(minutes.toInt()).uppercase()
    Row(Modifier.fillMaxWidth().padding(start = 18.dp, end = 12.dp, top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).padding(end = 8.dp)) {
            Text("$whenText  ·  ${LocalClock.time(event.start, home.zone)}", style = Type.label, color = Or)
            Text(event.title, style = BodyText, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        Box(Modifier.labAnchor("start-event")) {
            StartHere(lor, on, null, event.title.take(200), shortcutTitle = event.title)
        }
    }
    if (home.day.events.size > 1) {
        val next = home.day.events[1]
        Text("Then  ${LocalClock.time(next.start, home.zone)}   ${next.title}", Modifier.padding(horizontal = 18.dp), style = SmallText, maxLines = 1, overflow = TextOverflow.Ellipsis)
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
    Timer(lor, on)
    DayArc(home)
    Next(home)
    Events(home)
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
 * The timer on My Day and in Home's `today` block (lor-q5rj): the compact card on its own plate,
 * Start and Switch opening the picker over the page. Each tap sends `POST /device/timer` and the
 * card shows what the reply says is running; no Undo, as on the web.
 */
@Composable
internal fun Timer(lor: LorUi, on: PanelActions) {
    TimerInPage(
        lor.timer(), remember(on) { on.timerActions() },
        Modifier
            .padding(start = 10.dp, end = 10.dp, top = 12.dp)
            .fillMaxWidth()
            .background(Raised, Round.medium)
            .padding(12.dp),
        compact = true,
    )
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
