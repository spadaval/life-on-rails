package com.spadaval.lor.lor

import androidx.compose.runtime.Composable
import com.spadaval.lor.agent.panelUi
import com.spadaval.lor.agent.rememberAgentModel
import com.spadaval.lor.agent.rememberPanelActions
import com.spadaval.lor.home.LauncherPages
import com.spadaval.lor.home.StackBlock

/**
 * LoR's blocks in a stack (lor-lz97, decision lor-p86v). Their drawing is homecore's
 * (`LorBlockView.kt`, lor-rgx4). Past its rows a block says "N more", whose tap moves [grid] to the
 * Agent page (`needs-you`, `running`, `t3-queue`); `timer` is the Timer widget (lor-q5rj). Each
 * holds what it shows while composed: LoR's reader, and the T3 connection for the two that show T3.
 */
@Composable
internal fun LorBlock(block: StackBlock, grid: LauncherPages) {
    val (kind, t3, more) = when (block) {
        StackBlock.Today -> Triple(LorBlockKind.TODAY, false, null)
        StackBlock.NeedsYou -> Triple(LorBlockKind.NEEDS_YOU, true, { grid.openAgent() })
        StackBlock.Running -> Triple(LorBlockKind.RUNNING, true, { grid.openAgent() })
        StackBlock.T3Queue -> Triple(LorBlockKind.T3_QUEUE, false, { grid.openAgent() })
        StackBlock.Timer -> Triple(LorBlockKind.TIMER, false, null)
        else -> return
    }
    val model = rememberAgentModel(t3 = t3)
    LorBlock(kind, panelUi(model), rememberPanelActions(model), more)
}
