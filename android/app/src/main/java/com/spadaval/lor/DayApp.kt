package com.spadaval.lor

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.spadaval.lor.agent.panelUi
import com.spadaval.lor.agent.rememberAgentModel
import com.spadaval.lor.agent.rememberPanelActions
import com.spadaval.lor.lor.DayPage
import com.spadaval.lor.lor.LorPanel
import com.spadaval.lor.ui.*

@Composable
internal fun DayApp(settings: () -> Unit) {
    var page by rememberSaveable { mutableStateOf(DayPage.TODAY) }
    val model = rememberAgentModel(t3 = false, lists = true)
    val ui = panelUi(model)
    val actions = rememberPanelActions(model)
    BackHandler(page != DayPage.TODAY) { page = DayPage.TODAY }
    Column(Modifier.fillMaxSize().background(Bg).safeDrawingPadding()) {
        Box(Modifier.weight(1f)) {
            key(page) { LorPanel(ui, actions, page = page, navigate = { page = it }) }
        }
        Row(Modifier.fillMaxWidth().background(Well)) {
            for ((tab, title) in listOf(DayPage.TODAY to "Today", DayPage.TIME to "Time", DayPage.GOALS to "Goals", null to "Settings")) {
                val active = page == tab
                Column(
                    Modifier.weight(1f).selectable(active, role = Role.Tab, onClick = { if (tab == null) settings() else page = tab }),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Spacer(Modifier.fillMaxWidth().height(2.dp).background(if (active) Or else Edge))
                    Text(title.uppercase(), Modifier.padding(vertical = 16.dp), style = Type.title, color = if (active) Or else Mute)
                }
            }
        }
    }
}
