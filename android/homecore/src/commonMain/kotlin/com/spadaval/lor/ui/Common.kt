package com.spadaval.lor.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.Alignment
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

/*
 * What the app's tabs (Timer, Sensors, Settings) draw with: a card per section, an
 * error card, and the times they write. Each tab's drawing is in this package as a function of
 * plain state and callbacks; the app's screens (TimerScreen.kt and the rest) hold the state and do
 * the work.
 */

/** A section of a tab: a [panel] on the page, a step lighter than it, with its [title] in condensed caps. */
@Composable
fun Section(title: String? = null, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Column(modifier.fillMaxWidth().padding(vertical = 6.dp).panel().padding(16.dp)) {
        if (title != null) Text(title.uppercase(), style = Type.title, modifier = Modifier.padding(bottom = 8.dp))
        content()
    }
}

/** What failed, in a card of its own tone (Breach Plate) under a coral dot, so it isn't one more grey card. */
@Composable
fun ErrorNote(message: String) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 6.dp).panel(BadPlate).padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(6.dp).background(Bad, CircleShape))
        Text(message, style = Type.body, modifier = Modifier.padding(start = 10.dp))
    }
}

/** "3m ago", "2h ago", for [epochMs] seen at [now]; "never" for 0. */
fun ago(epochMs: Long, now: Long): String {
    if (epochMs <= 0) return "never"
    val s = ((now - epochMs) / 1000).coerceAtLeast(0)
    return when {
        s < 90 -> "${s}s ago"
        s < 90 * 60 -> "${s / 60}m ago"
        s < 36 * 3600 -> "${s / 3600}h ago"
        else -> "${s / 86400}d ago"
    }
}

/** "1h 12m", "4m 05s". */
fun elapsed(seconds: Long): String {
    val h = seconds / 3600
    val m = (seconds % 3600) / 60
    val s = seconds % 60
    return if (h > 0) "${h}h ${m.toString().padStart(2, '0')}m" else "${m}m ${s.toString().padStart(2, '0')}s"
}
