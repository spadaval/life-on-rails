package com.spadaval.lor.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.PrimaryTabRow
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

/** The LoR app's tabs, in order. */
object AppTabs {
    const val TIMER = 0
    const val SENSORS = 1
    const val SETTINGS = 2
    val names = listOf("Timer", "Sensors", "Settings")
}

/** The widest the app's content is drawn: a phone's column, centred on a wider screen (the Fold's inner one). */
val AppWidth = 600.dp

/** [content] no wider than [AppWidth], centred in the room it is given. */
@Composable
fun AppColumn(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Box(modifier.fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
        Box(Modifier.widthIn(max = AppWidth).fillMaxWidth()) { content() }
    }
}

/**
 * The LoR app's frame: while LoR isn't the home app ([isHome] false), a strip offering to make it
 * so ([setHome]); the tab row on [tab]; and [content], which draws the tab it is given. All three
 * keep to [AppColumn], so on the Fold's inner screen the tabs sit over the column they switch and
 * no field or row runs the width of the screen.
 */
@Composable
fun AppShell(tab: Int, choose: (Int) -> Unit, isHome: Boolean, setHome: () -> Unit, content: @Composable (Int) -> Unit) {
    Scaffold(
        topBar = {
            Column(Modifier.statusBarsPadding()) {
                if (!isHome) HomeRoleStrip(setHome)
                AppColumn {
                    PrimaryTabRow(selectedTabIndex = tab) {
                        AppTabs.names.forEachIndexed { i, label ->
                            Tab(
                                selected = tab == i, onClick = { choose(i) }, text = { Text(label) },
                                // DESIGN.md: the active one amber, the rest Dust.
                                selectedContentColor = MaterialTheme.colorScheme.primary,
                                unselectedContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }
        },
    ) { padding ->
        AppColumn(Modifier.fillMaxSize().padding(padding)) { content(tab) }
    }
}

/** The first run's first step (launcher polish 3.5): a strip above the tabs that offers to make LoR the home app. */
@Composable
private fun HomeRoleStrip(setHome: () -> Unit) {
    Surface(color = MaterialTheme.colorScheme.surfaceContainerHigh) {
        AppColumn {
            Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 12.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Use LoR as your home screen", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                PrimaryButton(onClick = setHome) { Text("Set as home") }
            }
        }
    }
}
