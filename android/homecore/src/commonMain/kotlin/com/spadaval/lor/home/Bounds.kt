package com.spadaval.lor.home

data class Bounds(val left: Float, val top: Float, val right: Float, val bottom: Float) {
    fun contains(x: Float, y: Float) = x in left..right && y in top..bottom
    val centerX: Float get() = (left + right) / 2
    val empty: Boolean get() = right <= left || bottom <= top
}

fun landOver(now: LayoutFile, original: LayoutFile, result: LayoutFile): LayoutFile {
    if (now.copy(locked = original.locked) != original) throw LayoutError(HOME_CHANGED)
    return result.copy(locked = now.locked)
}
