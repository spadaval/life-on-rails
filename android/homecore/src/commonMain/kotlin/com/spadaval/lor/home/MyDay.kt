package com.spadaval.lor.home

import com.spadaval.lor.json.JSONArray
import com.spadaval.lor.json.JSONObject

/*
 * How the owner arranges My Day (lor-iwab), kept in `layout.json`'s `my_day` beside `look`: the
 * order of its optional sections, which of them are hidden, and the goals and habits pinned to it.
 * The app's Today draws from the same, since it is My Day's page in the app.
 *
 * ```
 * "my_day": {
 *   "order": ["goals", "next", "habits", "recent", "needs-you", "tasks", "people"],
 *   "hidden": ["people"],
 *   "goals": ["<intent id>"],                               // pinned, in the order pinned
 *   "habits": ["<intent id>"]
 * }
 * ```
 *
 * Today (the timer, counted time, Quick Capture and the calendar) always leads and is not a section
 * here. Needs you can move but never hide: a flag is how LoR asks for the owner. A section the file
 * leaves out of `order` goes after those it names, in its default place among them, so a section a
 * later build adds shows up. A pinned id LoR no longer lists (a goal finished or archived) is kept
 * and draws nothing; the Goals page offers to unpin it. Pure, so the JVM tests reach all of it.
 */

/** A section of My Day the owner can move and, unless it is [NEEDS_YOU], hide. */
enum class DaySection(val id: String, val title: String) {
    NEXT("next", "Next or On this project"),
    GOALS("goals", "Goals"),
    HABITS("habits", "Habits"),
    RECENT("recent", "Recent activity"),
    NEEDS_YOU("needs-you", "Needs you"),
    TASKS("tasks", "Tasks"),
    PEOPLE("people", "People");

    /** Whether the owner may hide it: all but Needs you. */
    val hideable: Boolean get() = this != NEEDS_YOU

    companion object {
        fun of(id: String): DaySection? = entries.firstOrNull { it.id == id }
    }
}

/** The arrangement as the file holds it: [order] as written (possibly partial), [hidden], and pinned goal and habit ids. */
data class MyDay(
    val order: List<DaySection> = emptyList(),
    val hidden: Set<DaySection> = emptySet(),
    val goals: List<String> = emptyList(),
    val habits: List<String> = emptyList(),
) {
    /** Every section in the order drawn: those [order] names, then each left out in its default place. */
    val sections: List<DaySection>
        get() {
            val out = order.distinct().toMutableList()
            for (s in DaySection.entries) {
                if (s in out) continue
                // After the last section that comes before it by default and is already placed.
                val before = DaySection.entries.takeWhile { it != s }.lastOrNull { it in out }
                out.add(if (before == null) 0 else out.indexOf(before) + 1, s)
            }
            return out
        }

    /** The sections drawn, in order: [sections] without the hidden ones. */
    val shown: List<DaySection> get() = sections.filter { it !in hidden }

    /** [s] moved [by] places among all sections (negative is up); a move past either end stays at the end. */
    fun move(s: DaySection, by: Int): MyDay {
        val all = sections.toMutableList()
        val from = all.indexOf(s)
        val to = (from + by).coerceIn(0, all.size - 1)
        if (to == from) return this
        all.removeAt(from)
        all.add(to, s)
        return copy(order = all)
    }

    /** [s] hidden or shown again. Needs you is refused: a flag is how LoR asks for the owner. */
    fun hide(s: DaySection, hide: Boolean): MyDay {
        if (hide && !s.hideable) throw LayoutError("${s.title} can't be hidden")
        return copy(hidden = if (hide) hidden + s else hidden - s)
    }

    /** The goal [id] pinned (after those pinned before) or unpinned. */
    fun pinGoal(id: String, pin: Boolean): MyDay = copy(goals = pinned(goals, id, pin))

    /** The habit [id] pinned or unpinned. */
    fun pinHabit(id: String, pin: Boolean): MyDay = copy(habits = pinned(habits, id, pin))

    fun toJson(): JSONObject = JSONObject().apply {
        if (order.isNotEmpty()) put("order", JSONArray(order.map { it.id }))
        if (hidden.isNotEmpty()) put("hidden", JSONArray(DaySection.entries.filter { it in hidden }.map { it.id }))
        if (goals.isNotEmpty()) put("goals", JSONArray(goals))
        if (habits.isNotEmpty()) put("habits", JSONArray(habits))
    }

    companion object {
        /** Pins of each kind a file may hold; more would crowd My Day out. */
        const val MAX_PINS = 12

        private fun pinned(list: List<String>, id: String, pin: Boolean): List<String> {
            if (id.isBlank()) throw LayoutError("an id must not be empty")
            if (!pin) return list - id
            if (id in list) return list
            if (list.size >= MAX_PINS) throw LayoutError("My Day holds at most $MAX_PINS pins of a kind")
            return list + id
        }

        /** `my_day` as the file holds it, or a [LayoutError] naming where it is wrong. */
        fun parse(v: Any?): MyDay {
            val at = "my_day"
            if (v !is JSONObject) throw LayoutError("$at: must be an object")
            v.keys().asSequence().firstOrNull { it !in KEYS }?.let { throw LayoutError("$at: unknown field \"$it\" (allowed: ${KEYS.joinToString()})") }
            fun strings(key: String): List<String> {
                if (!v.has(key)) return emptyList()
                val a = v.opt(key) as? JSONArray ?: throw LayoutError("$at.$key: must be a list")
                return (0 until a.length()).map { i ->
                    val s = a.get(i) as? String
                    if (s.isNullOrBlank()) throw LayoutError("$at.$key[$i]: must be a non-empty string")
                    s
                }
            }
            fun sections(key: String): List<DaySection> = strings(key).mapIndexed { i, s ->
                DaySection.of(s) ?: throw LayoutError("$at.$key[$i]: must be one of ${DaySection.entries.joinToString { it.id }}, got \"$s\"")
            }
            val order = sections("order")
            if (order.toSet().size != order.size) throw LayoutError("$at.order: names a section twice")
            val hidden = sections("hidden").toSet()
            hidden.firstOrNull { !it.hideable }?.let { throw LayoutError("$at.hidden: ${it.title} can't be hidden") }
            val goals = strings("goals")
            val habits = strings("habits")
            for ((key, list) in listOf("goals" to goals, "habits" to habits)) {
                if (list.toSet().size != list.size) throw LayoutError("$at.$key: pins an id twice")
                if (list.size > MAX_PINS) throw LayoutError("$at.$key: at most $MAX_PINS")
            }
            return MyDay(order, hidden, goals, habits)
        }

        private val KEYS = listOf("order", "hidden", "goals", "habits")
    }
}

/** The first [count] of [all] by id, after those [pinned] names in pin order; ids [all] lacks (stale pins) are skipped. Pinned ones always show. */
fun <T> pinnedFirst(all: List<T>, pinned: List<String>, count: Int, id: (T) -> String): List<T> {
    val byId = all.associateBy(id)
    val pins = pinned.mapNotNull { byId[it] }
    val rest = all.filter { id(it) !in pinned }
    return pins + rest.take((count - pins.size).coerceAtLeast(0))
}
