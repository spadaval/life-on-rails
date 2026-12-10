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
import com.spadaval.lor.ui.panel

/** LoR's blocks a home stack can hold (`StackBlock`'s `today`, `needs-you`, `running`, `t3-queue`, `timer`). */
enum class LorBlockKind { TODAY, NEEDS_YOU, RUNNING, T3_QUEUE, TIMER }

/**
 * LoR's blocks in a stack (lor-lz97, decision lor-p86v), each a section in a
 * card over the wallpaper: `today`, `needs-you` (3 cards), `running` (3 turns) and `t3-queue`
 * (5 tasks), and `timer` (the Timer widget). Past its rows a block says "N more", whose tap ([more]) moves home's grid to the
 * layout's `t3` panel (`needs-you`, `running`) or `lor` panel (`t3-queue`), null when it has none.
 */
@Composable
fun LorBlock(kind: LorBlockKind, ui: PanelUi, on: PanelActions, more: (() -> Unit)?) {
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
