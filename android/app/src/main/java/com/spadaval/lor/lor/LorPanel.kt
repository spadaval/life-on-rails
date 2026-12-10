package com.spadaval.lor.lor

import androidx.compose.runtime.Composable
import com.spadaval.lor.agent.HomeGrid
import com.spadaval.lor.agent.panelUi
import com.spadaval.lor.agent.rememberAgentModel
import com.spadaval.lor.agent.rememberPanelActions

/*
 * My Day, the layout file's `lor` panel (lor-lz97, decision lor-p86v; lor-r36x): the day from LoR. Its drawing
 * is homecore's (`LorPanelView.kt`, lor-rgx4); this holds what it shows while it is on screen and
 * carries out its taps and writes (through [com.spadaval.lor.lor.LorWrites]).
 */

/** My Day. While composed and home is started, it holds LoR's reader with the lists. */
@Composable
fun LorPanel() {
    val model = rememberAgentModel(t3 = false, lists = true)
    LorPanel(panelUi(model), rememberPanelActions(model), HomeGrid)
}
