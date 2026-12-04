package com.spadaval.lor.home

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.spadaval.lor.ui.StateFill
import com.spadaval.lor.ui.Txt
import com.spadaval.lor.ui.Type
import com.spadaval.lor.ui.framedPanel

/**
 * A `widget` block: drawn at its column's width (or centred at its provider's `maxResizeWidth`
 * when narrower) and at the block's height. A widget whose provider is gone draws a framed note.
 */
@Composable
internal fun WidgetBlock(block: StackBlock.Widget, home: HomeContext) {
    val platform = home.actions
    // Looked up again when the app list changes, so an app turned off or on shows at once.
    val info = remember(block.id, block.provider, home.apps) { platform.widget(block.id, block.provider) }
    if (info == null) return GoneWidget(block, platform)
    val density = LocalDensity.current.density
    val maxResizeDp = if (info.maxResizeWidth > 0) info.maxResizeWidth / density else 0f
    BoxWithConstraints(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp)) {
        val width = if (maxResizeDp > 0f) minOf(maxWidth.value, maxResizeDp) else maxWidth.value
        Box(Modifier.align(Alignment.TopCenter).size(width.dp, block.height.dp)) {
            platform.WidgetView(block, info, width, Modifier.fillMaxSize())
        }
    }
}

@Composable
private fun GoneWidget(block: StackBlock.Widget, platform: HomePlatform) {
    val app = remember(block.provider) { platform.appLabel(block.provider) }
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp).height(block.height.dp)
            .framedPanel(StateFill).padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text("$app's widget isn't available.", style = Type.body.copy(color = Txt), maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("Its app is gone or turned off.", style = Type.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}
