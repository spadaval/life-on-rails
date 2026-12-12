package com.spadaval.lor.lor

import com.spadaval.lor.lor.DayFocus.Habit

/**
 * A habit's 28 days as the server counts them (`habitWeeks` and `habitProgress` in
 * `src/server/history.ts`): logs only. [Habit.History.days]' sensed words never count.
 * The lab replays a log or a removal through [log], as the server's next read would draw it.
 */
object HabitDays {
    /** A daily habit: days that met the count, of 7. A weekly one: logs, of the count. */
    fun weeks(days: List<Habit.Day>, weeks: List<Habit.Week>, frequency: Int, horizon: String): List<Habit.Week> = weeks.map { w ->
        val inside = days.filter { it.date >= w.from && it.date <= w.to }
        val logged = inside.sumOf { it.logged }
        if (horizon == "day") w.copy(logged = logged, done = inside.count { it.logged >= frequency }, of = 7)
        else w.copy(logged = logged, done = logged, of = frequency)
    }

    fun progress(days: List<Habit.Day>, frequency: Int, horizon: String): Habit.Progress =
        if (horizon == "day") {
            val today = days.lastOrNull()?.logged ?: 0
            Habit.Progress(today, frequency, "$today of $frequency today")
        } else {
            val week = days.takeLast(7).sumOf { it.logged }
            Habit.Progress(week, frequency, "$week of $frequency in the last 7 days")
        }

    /** [h] after one more log on [date], or with [remove] one fewer (never below none). */
    fun log(h: Habit, date: String, remove: Boolean): Habit {
        val x = h.history ?: return if (remove) h else h.copy(today = h.today + 1, logged = h.logged + 1)
        if (x.days.none { it.date == date }) return h
        val days = x.days.map { if (it.date == date) it.copy(logged = (it.logged + if (remove) -1 else 1).coerceAtLeast(0)) else it }
        val history = x.copy(days = days, weeks = weeks(days, x.weeks, x.frequency, x.horizon), progress = progress(days, x.frequency, x.horizon))
        return h.copy(today = days.last().logged, logged = days.takeLast(7).sumOf { it.logged }, history = history)
    }

    /** "Today", "Yesterday", or the weekday and date ("Tue 9"). */
    fun dayName(date: String, today: String, yesterday: String?): String = when (date) {
        today -> "Today"
        yesterday -> "Yesterday"
        else -> date.takeLast(2).trimStart('0').let { d -> "${weekday(date)} $d" }
    }

    /** The weekday of a "YYYY-MM-DD", from its Julian day number (whose remainder by 7 is 0 on a Monday). */
    fun weekday(date: String): String {
        val y = date.substring(0, 4).toInt()
        val m = date.substring(5, 7).toInt()
        val d = date.substring(8, 10).toInt()
        val a = (14 - m) / 12
        val yy = y + 4800 - a
        val mm = m + 12 * a - 3
        val jdn = d + (153 * mm + 2) / 5 + 365 * yy + yy / 4 - yy / 100 + yy / 400 - 32045
        return listOf("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")[jdn % 7]
    }
}
