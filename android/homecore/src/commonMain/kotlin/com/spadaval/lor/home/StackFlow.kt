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
}
