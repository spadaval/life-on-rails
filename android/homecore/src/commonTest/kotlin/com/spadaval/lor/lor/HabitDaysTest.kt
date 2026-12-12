package com.spadaval.lor.lor

import com.spadaval.lor.lor.DayFocus.Habit
import kotlin.test.Test
import kotlin.test.assertEquals

class HabitDaysTest {
    private fun day(n: Int, logged: Int = 0, sensed: String? = null) = Habit.Day("2026-10-${(n + 1).toString().padStart(2, '0')}", logged, sensed)
    private val weeks = (0 until 4).map { i -> Habit.Week("2026-10-${(7 * i + 1).toString().padStart(2, '0')}", "2026-10-${(7 * i + 7).toString().padStart(2, '0')}", i == 3, 0, 0, 0) }

    private fun habit(days: List<Habit.Day>, frequency: Int = 3, horizon: String = "week") = Habit(
        "h", "Walk", 0, 0, null, null,
        Habit.History(frequency, horizon, "movement", HabitDays.progress(days, frequency, horizon), days, HabitDays.weeks(days, weeks, frequency, horizon)),
    )

    @Test fun sensedDaysNeverCount() {
        val sensed = habit((0 until 28).map { day(it, sensed = "9,000 steps") })
        val quiet = habit((0 until 28).map { day(it) })
        assertEquals(quiet.history!!.weeks, sensed.history!!.weeks)
        assertEquals(quiet.history!!.progress, sensed.history!!.progress)
        assertEquals(0, sensed.history!!.progress.done)
    }

    @Test fun loggingYesterdayAndTakingItBack() {
        val h = habit((0 until 28).map { day(it, sensed = if (it == 26) "1 workout" else null) })
        val logged = HabitDays.log(h, "2026-10-27", remove = false)
        assertEquals(1, logged.logged)
        assertEquals(0, logged.today)
        assertEquals(Habit.Progress(1, 3, "1 of 3 in the last 7 days"), logged.history!!.progress)
        assertEquals("1 workout", logged.history!!.days[26].sensed)
        val back = HabitDays.log(logged, "2026-10-27", remove = true)
        assertEquals(h.history, back.history)
        // Never below none.
        assertEquals(0, HabitDays.log(back, "2026-10-27", remove = true).history!!.days[26].logged)
    }

    @Test fun aDailyHabitCountsDaysThatMetIt() {
        val h = habit((0 until 28).map { day(it, logged = if (it < 3) it else 0) }, frequency = 1, horizon = "day")
        assertEquals(Habit.Week("2026-10-01", "2026-10-07", false, 3, 2, 7), h.history!!.weeks[0])
        assertEquals("0 of 1 today", h.history!!.progress.label)
    }

    @Test fun dayNames() {
        assertEquals("Wed", HabitDays.weekday("2026-10-14"))
        assertEquals("Sun", HabitDays.weekday("2026-11-01"))
        assertEquals("Yesterday", HabitDays.dayName("2026-10-13", "2026-10-14", "2026-10-13"))
        assertEquals("Fri 9", HabitDays.dayName("2026-10-09", "2026-10-14", "2026-10-13"))
    }
}
