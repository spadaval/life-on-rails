package com.spadaval.lor.home

import kotlin.test.Test
import kotlin.test.assertEquals

class StackFlowTest {
    @Test
    fun wideRightColumnScrollPreservesBlockAndOffsetWhenFoldedToNarrow() {
        // Blocks 0, 1 in wide left column; blocks 2, 3 in wide right column.
        val rightTops = mapOf(2 to 0, 3 to 400)
        val narrowTops = mapOf(0 to 0, 1 to 300, 2 to 650, 3 to 1050)
        // Left column at 0, right column scrolled 120px into block 3 (520px total).
        val activeCol = StackFlow.activeWideColumn(leftScrollPx = 0, rightScrollPx = 520, lastScrolledCol = 1)
        assertEquals(1, activeCol)
        val anchor = StackFlow.anchorForScroll(rightTops, 520)!!
        assertEquals(StackFlow.ScrollAnchor(blockIndex = 3, offsetPx = 120), anchor)
        assertEquals(1170, StackFlow.scrollTargetForAnchor(narrowTops, anchor))
    }

    @Test
    fun narrowBottomBlockScrollMapsToWideRightColumnOnUnfold() {
        val narrowTops = mapOf(0 to 0, 1 to 300, 2 to 650, 3 to 1050)
        val rightTops = mapOf(2 to 0, 3 to 400)
        // Scrolled 80px into block 2 in narrow layout (730px total).
        val anchor = StackFlow.anchorForScroll(narrowTops, 730)!!
        assertEquals(StackFlow.ScrollAnchor(blockIndex = 2, offsetPx = 80), anchor)
        assertEquals(80, StackFlow.scrollTargetForAnchor(rightTops, anchor))
    }

    @Test
    fun activeWideColumnFallsBackToRightWhenOnlyRightIsScrolled() {
        assertEquals(1, StackFlow.activeWideColumn(leftScrollPx = 0, rightScrollPx = 250, lastScrolledCol = 0))
        assertEquals(0, StackFlow.activeWideColumn(leftScrollPx = 180, rightScrollPx = 0, lastScrolledCol = 1))
    }
}
