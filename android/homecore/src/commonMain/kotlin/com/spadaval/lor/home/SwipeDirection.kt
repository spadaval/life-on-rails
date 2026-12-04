package com.spadaval.lor.home

enum class Way(val horizontal: Boolean, val sign: Int) {
    LEFT(true, -1), RIGHT(true, 1), UP(false, -1), DOWN(false, 1);

    val opposite: Way get() = when (this) {
        LEFT -> RIGHT
        RIGHT -> LEFT
        UP -> DOWN
        DOWN -> UP
    }

    companion object {
        /** The way a finger that moved ([dx], [dy]) takes the grid: the other way from the finger, along its larger component. */
        fun ofSwipe(dx: Float, dy: Float): Way =
            if (kotlin.math.abs(dx) > kotlin.math.abs(dy)) (if (dx < 0) RIGHT else LEFT) else (if (dy < 0) DOWN else UP)
    }
}
