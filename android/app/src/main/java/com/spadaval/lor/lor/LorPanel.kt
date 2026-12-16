package com.spadaval.lor.lor

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.spadaval.lor.LorApp
import com.spadaval.lor.MainActivity
import com.spadaval.lor.agent.HomeGrid
import com.spadaval.lor.agent.panelUi
import com.spadaval.lor.agent.rememberAgentModel
import com.spadaval.lor.agent.rememberPanelActions
import com.spadaval.lor.home.LayoutFile
import com.spadaval.lor.home.LayoutState
import com.spadaval.lor.home.MyDay
import com.spadaval.lor.home.shown
import com.spadaval.lor.ui.SettingsRoute

/*
 * My Day, the layout file's `lor` panel (lor-lz97, decision lor-p86v; lor-r36x): the day from LoR. Its drawing
 * is homecore's (`LorPanelView.kt`, lor-rgx4); this holds what it shows while it is on screen and
 * carries out its taps and writes (through [com.spadaval.lor.lor.LorWrites]).
 */

/**
 * My Day. While composed and home is started, it holds LoR's reader with the lists. Its
 * arrangement (lor-iwab) is `layout.json`'s `my_day`, written through home's [edit] so its Undo
 * bar says so; "Arrange My Day" opens Settings' My Day page.
 */
@Composable
fun LorPanel(edit: (String, (LayoutFile) -> LayoutFile) -> Unit) {
    val model = rememberAgentModel(t3 = false, lists = true, assistant = true)
    val context = LocalContext.current
    LorPanel(panelUi(model), rememberPanelActions(model), HomeGrid, day = rememberDayArrangement(edit), arrange = { MainActivity.open(context, SettingsRoute.MY_DAY) })
}

/**
 * My Day's arrangement as the process's layout store has it: the file's (the last good one while it
 * is broken), writable only while the file parses. [edit] writes a change of the whole file.
 */
@Composable
internal fun rememberDayArrangement(edit: (String, (LayoutFile) -> LayoutFile) -> Unit): DayArrangement {
    val store = (LocalContext.current.applicationContext as LorApp).home
    val layout by store.layout.collectAsStateWithLifecycle()
    val myDay = layout.shown?.myDay ?: MyDay()
    return DayArrangement(myDay, if (layout is LayoutState.Ready) { say, change -> edit(say) { f -> f.copy(myDay = change(f.myDay)) } } else null)
}
