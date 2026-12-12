package com.spadaval.lor.lor

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.spadaval.lor.agent.Gates
import com.spadaval.lor.agent.LorUi
import com.spadaval.lor.agent.NeedsYou
import com.spadaval.lor.agent.PanelActions
import com.spadaval.lor.agent.PanelUi
import com.spadaval.lor.agent.Running
import com.spadaval.lor.agent.ServiceState
import androidx.compose.runtime.remember
import com.spadaval.lor.agent.timerActions
import com.spadaval.lor.ui.Notice
import com.spadaval.lor.ui.SectionHeader
import com.spadaval.lor.ui.TimerInPage
import com.spadaval.lor.ui.StateFill
import com.spadaval.lor.ui.Unreachable
import com.spadaval.lor.ui.Unseen
import com.spadaval.lor.ui.panel

/** LoR's blocks a home stack can hold (`StackBlock`'s `today`, `needs-you`, `running`, `t3-queue`, `timer`, and one `goal` or `habit` by id). */
enum class LorBlockKind { TODAY, NEEDS_YOU, RUNNING, T3_QUEUE, TIMER, GOAL, HABIT }

/**
 * LoR's blocks in a stack (lor-lz97, decision lor-p86v), each a section in a
 * card over the wallpaper: `today`, `needs-you` (3 cards), `running` (3 turns) and `t3-queue`
 * (5 tasks), and `timer` (the Timer widget). Past its rows a block says "N more", whose tap ([more]) moves home's grid to the
 * layout's `t3` panel (`needs-you`, `running`) or `lor` panel (`t3-queue`), null when it has none.
 */
@Composable
fun LorBlock(kind: LorBlockKind, ui: PanelUi, on: PanelActions, more: (() -> Unit)?, id: String? = null, remove: (() -> Unit)? = null) {
    Column(Modifier.padding(horizontal = 12.dp, vertical = 6.dp).fillMaxWidth().panel(StateFill).padding(bottom = 10.dp)) {
        when (kind) {
            LorBlockKind.TODAY -> { Today(ui.lor, on); Notice(ui.notice) }
            LorBlockKind.NEEDS_YOU -> { NeedsYou(ui, on, max = 3, more = more); Stale(ui.lor, on); Notice(ui.notice) }
            LorBlockKind.RUNNING -> { Running(ui, on, max = 3, more = more); Notice(ui.notice) }
            LorBlockKind.T3_QUEUE -> { AgentTasks(ui, on, max = 5, more = more); Stale(ui.lor, on); Notice(ui.notice) }
            // The Timer widget (lor-q5rj): the timer's card at full size, its picker over the page.
            LorBlockKind.TIMER -> {
                SectionHeader("Timer")
                TimerInPage(ui.lor.timer(), remember(on) { on.timerActions() }, Modifier.padding(horizontal = 18.dp))
            }
            LorBlockKind.GOAL, LorBlockKind.HABIT -> { PinnedBlock(kind == LorBlockKind.GOAL, id.orEmpty(), ui.lor, on, remove); Stale(ui.lor, on); Notice(ui.notice) }
        }
    }
}

/**
 * Where LoR stands and how old what the block still shows is, with Retry, as `today` says it: each
 * block may stand alone in a stack, so each says it. Nothing when LoR was read, or when nothing was
 * ever read (the block's own line says so then).
 */
@Composable
private fun Stale(lor: LorUi, on: PanelActions) {
    val home = lor.home ?: return
    val down = lor.state?.takeIf { it != ServiceState.Ready } ?: return
    Unreachable("${Gates.banner(home.now, lor.now)}. ${Gates.lorLine(down)}", lor.retrying, on.retry)
}

/**
 * A goal or a habit pinned to Home (lor-iwab): a goal's last 7 days against its target with Start,
 * Switch or Running; a habit's progress and 28 days with Did it. Its title opens it on Goals in
 * the dashboard. Before LoR is read it says where LoR stands; when LoR's reply has no such active
 * goal or habit (finished, archived, or an id from another LoR) it says so, with Remove ([remove],
 * null while Home is locked).
 */
@Composable
private fun PinnedBlock(goal: Boolean, id: String, lor: LorUi, on: PanelActions, remove: (() -> Unit)?) {
    val home = lor.home
    val kind = if (goal) "Goal" else "Habit"
    if (home == null) {
        SectionHeader(kind)
        val down = lor.state?.takeIf { it != ServiceState.Ready }
        if (down == null) Unseen("Reading LoR…") else Unreachable(Gates.lorLine(down), lor.retrying, on.retry)
        return
    }
    val focus = home.focus
    val g = if (goal) focus?.goals?.firstOrNull { it.id == id } else null
    val h = if (!goal) focus?.habits?.firstOrNull { it.id == id } else null
    if (g == null && h == null) {
        SectionHeader(kind)
        Unseen("This ${kind.lowercase()} isn't among LoR's active ${kind.lowercase()}s any more.")
        if (remove != null) androidx.compose.foundation.layout.Row(Modifier.padding(horizontal = 12.dp)) {
            com.spadaval.lor.ui.QuietButton(onClick = remove, colors = com.spadaval.lor.ui.DismissColors) { androidx.compose.material3.Text("Remove") }
        }
        return
    }
    if (g != null) {
        SectionHeader(kind, "Last 7 days")
        GoalRow(lor, on, g)
    } else if (h != null) {
        SectionHeader(kind, "Today")
        HabitRow(lor, on, h, strip = true)
    }
}
