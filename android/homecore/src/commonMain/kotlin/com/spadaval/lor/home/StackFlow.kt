package com.spadaval.lor.home

object StackFlow {
    /**
     * A stack's blocks in its wide form, as columns left to right, each top to bottom: split in
     * reading order, the left column taking the first half, rounded up. One block is a single
     * column across the panel. Generic, so the rule is tested on more blocks than the file has types.
     */
    fun <T> wide(blocks: List<T>): List<List<T>> {
        if (blocks.size <= 1) return listOf(blocks)
        val split = (blocks.size + 1) / 2
        return listOf(blocks.take(split), blocks.drop(split))
    }

    /** The block in view at a scroll position and how many pixels past its top the viewport sits. */
    data class ScrollAnchor(val blockIndex: Int, val offsetPx: Int)

    /**
     * Picks the visible block at [scrollPx] from [blockTops] (block index -> top Y in px within its
     * column): the last block whose top is at or above [scrollPx], or the first block if none is.
     */
    fun anchorForScroll(blockTops: Map<Int, Int>, scrollPx: Int): ScrollAnchor? {
        if (blockTops.isEmpty()) return null
        val sorted = blockTops.entries.sortedBy { it.value }
        val chosen = sorted.lastOrNull { it.value <= scrollPx } ?: sorted.first()
        return ScrollAnchor(chosen.key, (scrollPx - chosen.value).coerceAtLeast(0))
    }

    /**
     * Converts a saved [anchor] into the target scroll offset in the new layout's [blockTops],
     * keeping the same block and intra-block offset in view across a fold/unfold reflow.
     */
    fun scrollTargetForAnchor(blockTops: Map<Int, Int>, anchor: ScrollAnchor): Int? {
        val top = blockTops[anchor.blockIndex] ?: return null
        return (top + anchor.offsetPx).coerceAtLeast(0)
    }

    /**
     * Chooses which wide column to preserve when folding from two columns to one: prefer
     * [lastScrolledCol] if it is scrolled, else whichever column is scrolled, else column 0.
     */
    fun activeWideColumn(leftScrollPx: Int, rightScrollPx: Int, lastScrolledCol: Int): Int = when {
        lastScrolledCol == 1 && rightScrollPx > 0 -> 1
        lastScrolledCol == 0 && leftScrollPx > 0 -> 0
        rightScrollPx > 0 -> 1
        else -> 0
    }
}
