package com.spadaval.lor.lor

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * The server owns day boundaries, counted seconds, seven-day totals and the four weeks of history
 * (`src/server/history.ts`). A habit's history counts logs only: what a sensor saw rides beside a day
 * as [Habit.Day.sensed] and never adds to [Habit.Day.logged], a week or the progress.
 */
@Serializable
data class DayFocus(
    val counted: Int,
    val goals: List<Goal>,
    val habits: List<Habit>,
    val recent: List<Session>,
    /** One thing for the next free stretch (`src/server/nextAction.ts`); null while a timer runs, and from an older server. */
    val suggestion: Suggestion? = null,
    /** What to keep beside a timer running on a project or a task; null otherwise, and from an older server. */
    val context: Context? = null,
) {
    @Serializable data class Goal(val id: String, val title: String, val hours: Double, val target: Double?, val history: History? = null) {
        /** Four rolling weeks, oldest first, and where the hours came from. */
        @Serializable data class History(
            val weeks: List<Week>,
            @SerialName("total_hours") val totalHours: Double = 0.0,
            @SerialName("last_progress") val lastProgress: Last? = null,
            val contributors: List<Contributor> = emptyList(),
            @SerialName("other_hours") val otherHours: Double = 0.0,
            @SerialName("next_action") val nextAction: Next? = null,
            val completed: List<Done> = emptyList(),
            val sessions: List<Sitting> = emptyList(),
        )
        @Serializable data class Week(val from: String, val to: String, val current: Boolean, val hours: Double)
        @Serializable data class Last(val what: String, val on: String, @SerialName("on_id") val onId: String, val at: String)
        @Serializable data class Contributor(val id: String, val title: String, val hours: Double, @SerialName("week_hours") val weekHours: Double)
        @Serializable data class Next(
            val text: String,
            @SerialName("task_id") val taskId: String? = null,
            @SerialName("project_id") val projectId: String? = null,
            val project: String? = null,
        )
        @Serializable data class Done(val id: String, val title: String, val at: String)
        /** A session under the goal; [href] opens it in Time. */
        @Serializable data class Sitting(
            val intent: String,
            val note: String? = null,
            val date: String,
            val href: String,
            @SerialName("when") val time: String,
        )
    }

    @Serializable data class Habit(
        val id: String, val title: String, val today: Int, val logged: Int, val evidence: String?, val cadence: String?,
        val history: History? = null,
    ) {
        @Serializable data class History(
            val frequency: Int,
            val horizon: String,
            val evidence: String? = null,
            val progress: Progress,
            /** The 28 local days, oldest first: the last is today. */
            val days: List<Day>,
            val weeks: List<Week>,
        )
        @Serializable data class Progress(val done: Int, val of: Int, val label: String)
        @Serializable data class Day(val date: String, val logged: Int, val sensed: String? = null)
        @Serializable data class Week(val from: String, val to: String, val current: Boolean, val logged: Int, val done: Int, val of: Int)
    }

    @Serializable data class Session(val id: String, val title: String, val intent: String?, val note: String?, val start: String, val end: String)

    /**
     * One startable thing for the next free stretch, why, and another thing or a break. A length is said
     * only as known: [Pick.fits] is true only for an estimate within the stretch, never for a guess or an unknown.
     */
    @Serializable data class Suggestion(
        val stretch: Stretch? = null,
        val pick: Pick? = null,
        val alternative: Pick? = null,
        val rest: Rest? = null,
        val note: String? = null,
    ) {
        @Serializable data class Stretch(
            @SerialName("t_start") val start: String,
            @SerialName("t_end") val end: String,
            val minutes: Int,
            @SerialName("starts_now") val startsNow: Boolean,
        )
        @Serializable data class Pick(
            @SerialName("intent_id") val intentId: String,
            @SerialName("task_id") val taskId: String? = null,
            val title: String,
            val kind: String,
            val project: Ref? = null,
            val length: Length? = null,
            val fits: Boolean? = null,
            val reason: String,
        ) {
            /** "1h estimated, fits", "About 40m, a guess from past sessions", or "Length unknown". */
            val lengthLine: String get() = when {
                length == null -> "Length unknown"
                length.source == "guess" -> "About ${minutesLabel(length.minutes)}, a guess from past sessions"
                else -> "${minutesLabel(length.minutes)} estimated" + (if (fits == true) ", fits" else "")
            }
            /** Where it opens on Goals: the task, or the project whose written next step it is. */
            val openId: String get() = taskId ?: project?.id ?: intentId
        }
        @Serializable data class Length(val minutes: Int, val source: String)
        @Serializable data class Rest(val minutes: Int, val reason: String)
    }

    @Serializable data class Ref(val id: String, val title: String)

    /** A project's last change, next step, open work, notes, time and T3 threads, kept beside its running timer. */
    @Serializable data class Context(
        @SerialName("intent_id") val intentId: String,
        val project: Ref? = null,
        val task: Ref? = null,
        @SerialName("last_change") val lastChange: Change? = null,
        @SerialName("next_step") val nextStep: Step? = null,
        val open: List<Open> = emptyList(),
        @SerialName("open_count") val openCount: Int = 0,
        val notes: Notes = Notes(),
        @SerialName("today_s") val todaySeconds: Int = 0,
        @SerialName("week_hours") val weekHours: Double = 0.0,
        val threads: List<Thread> = emptyList(),
    ) {
        @Serializable data class Change(val text: String, val at: String)
        @Serializable data class Step(val text: String, @SerialName("task_id") val taskId: String? = null)
        @Serializable data class Open(val id: String, val title: String, val agent: Boolean = false, val waiting: Boolean = false, val thread: String? = null)
        @Serializable data class Notes(val page: String? = null, val outcome: String? = null, val project: String? = null, val description: String? = null)
        @Serializable data class Thread(val id: String, val label: String)
    }

    companion object {
        private val wire = Json { ignoreUnknownKeys = true }
        fun read(text: String): DayFocus = wire.decodeFromString(text)
    }
}
