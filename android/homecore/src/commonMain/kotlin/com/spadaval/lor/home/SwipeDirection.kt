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
        /**
         * The way a finger that moved ([dx], [dy]) takes the grid: the other way from the finger,
         * along the axis its travel is [FollowMotion.DOMINANCE] times the other's. Null while
         * neither is: a diagonal picks no axis until the finger leans one way (lor-3lm3).
         */
        fun ofSwipe(dx: Float, dy: Float): Way? {
            val x = kotlin.math.abs(dx)
            val y = kotlin.math.abs(dy)
            return when {
                x >= FollowMotion.DOMINANCE * y -> if (dx < 0) RIGHT else LEFT
                y >= FollowMotion.DOMINANCE * x -> if (dy < 0) DOWN else UP
                else -> null
            }
        }
    }
}
