package com.spadaval.lor.home

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.spadaval.lor.lab.labAnchor
import com.spadaval.lor.ui.PanelFace
import com.spadaval.lor.ui.Round
import com.spadaval.lor.ui.TouchTarget
import com.spadaval.lor.ui.Txt
import com.spadaval.lor.ui.Type
import com.spadaval.lor.ui.panel

/*
 * The Home overview (lor-znz1): what a long press on empty Home opens. The page stands smaller on
 * a dimmed wallpaper (HomeScreen.kt draws that), and a bar at the bottom holds what the hold menu
 * held that opens something: Widgets, Wallpaper, Home settings. It replaces the three-row popup
 * (`HomeMenu`), which pointed at the finger wherever it landed and held the Lock switch; the lock
 * is a setting, and is in Home settings now.
 *
 * After Launcher3's overview as Lawnchair carries it (Apache-2.0, ideas only): the workspace
 * shrinks and `OptionsPopupView` offers Widgets, Wallpaper and Home settings. A swipe still turns
 * between Home pages, so a widget can be added to any of them.
 */

/** The overview's entries, in the bar's order. */
enum class OverviewAction(val label: String) { WIDGETS("Widgets"), WALLPAPER("Wallpaper"), SETTINGS("Home settings") }

/**
 * Over the zoomed-out page: a press anywhere on it closes the overview, and the action bar stands
 * at the bottom, coming in with [shown] (0 to 1).
 */
@Composable
internal fun BoxScope.HomeOverview(ui: HomeUi, home: HomeContext, shown: () -> Float) {
    // The page under it takes no press of its own while it is small.
    Box(
        Modifier.fillMaxSize().labAnchor("overview")
            .semantics { contentDescription = "Home overview. Tap to close." }
            .pointerInput(ui) { detectTapGestures { ui.overview = false } },
    )
    Row(
        Modifier.align(Alignment.BottomCenter)
            .windowInsetsPadding(WindowInsets.bars)
            .padding(start = 16.dp, end = 16.dp, bottom = 20.dp)
            .widthIn(max = 420.dp).fillMaxWidth()
            .graphicsLayer {
                val p = shown()
                alpha = p
                translationY = (1f - p) * 24.dp.toPx()
            }
            .panel(PanelFace, Round.large)
            .labAnchor("overview-bar")
            // A press between two actions is the bar's, not the page's.
            .swallowTaps()
            .padding(horizontal = 8.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        OverviewAction.entries.forEach { action ->
            OverviewButton(action) {
                when (action) {
                    // Adding a widget edits home, so a locked home says so and opens nothing (lor-zzyy).
                    OverviewAction.WIDGETS -> if (home.locked) home.sayLocked() else ui.widgetPicker = ui.grid.cell
                    OverviewAction.WALLPAPER -> { ui.overview = false; home.actions.wallpaper() }
                    OverviewAction.SETTINGS -> { ui.overview = false; home.actions.settings() }
                }
            }
        }
    }
}

/** One of the bar's actions: a line glyph over its name, a [TouchTarget] tall at least. */
@Composable
private fun RowScope.OverviewButton(action: OverviewAction, onClick: () -> Unit) {
    Column(
        Modifier.weight(1f).heightIn(min = TouchTarget).clip(Round.medium)
            .clickable(role = Role.Button, onClick = onClick)
            .labAnchor("overview:${action.name.lowercase()}")
            .padding(vertical = 10.dp, horizontal = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Canvas(Modifier.size(22.dp)) { drawAction(action) }
        Spacer(Modifier.height(5.dp))
        Text(action.label, style = Type.body.copy(color = Txt, fontSize = 13.sp), maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** Draws [action]'s glyph in a 24-unit square scaled to this canvas, in Starlight lines, as the popover's glyphs are. */
private fun DrawScope.drawAction(action: OverviewAction) {
    val u = size.minDimension / 24f
    val w = 1.8f * u
    val line = Stroke(w)
    fun p(x: Float, y: Float) = Offset(x * u, y * u)
    fun box(x: Float, y: Float, side: Float, h: Float = side) = drawRoundRect(Txt, p(x, y), Size(side * u, h * u), CornerRadius(2.5f * u), style = line)
    when (action) {
        // Two sizes of tile, as widgets are.
        OverviewAction.WIDGETS -> {
            box(3f, 3f, 8f)
            box(13f, 3f, 8f)
            box(3f, 13f, 18f, 8f)
        }
        // A framed picture: a hill and a sun.
        OverviewAction.WALLPAPER -> {
            box(3f, 4f, 18f, 16f)
            val hill = Path().apply { moveTo(5f * u, 18f * u); lineTo(10f * u, 12f * u); lineTo(13f * u, 15f * u); lineTo(16f * u, 12.5f * u); lineTo(19f * u, 16f * u) }
            drawPath(hill, Txt, style = line)
            drawCircle(Txt, 1.4f * u, p(16f, 8.5f))
        }
        // Three sliders.
        OverviewAction.SETTINGS -> {
            listOf(6f to 15f, 12f to 8f, 18f to 13f).forEach { (y, knob) ->
                drawLine(Txt, p(3f, y), p(21f, y), w)
                drawCircle(PanelFace, 2.6f * u, p(knob, y))
                drawCircle(Txt, 2.6f * u, p(knob, y), style = line)
            }
        }
    }
}
