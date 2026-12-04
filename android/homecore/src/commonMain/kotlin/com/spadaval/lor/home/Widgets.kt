package com.spadaval.lor.home

import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@Composable
internal fun WidgetBlock(block: StackBlock.Widget, platform: HomePlatform) {
    val facts = platform.widget(block.id, block.provider)
    BoxWithConstraints(Modifier.fillMaxWidth().height(block.height.dp)) {
        if (facts == null) Text("Widget unavailable: ${platform.appLabel(block.provider)}")
        else {
            val width = if (facts.maxResizeWidth > 0) minOf(maxWidth, facts.maxResizeWidth.dp) else maxWidth
            platform.WidgetView(block, facts, width.value, Modifier.width(width).fillMaxHeight())
        }
    }
}
