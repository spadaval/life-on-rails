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

    companion object {
        private val wire = Json { ignoreUnknownKeys = true }
        fun read(text: String): DayFocus = wire.decodeFromString(text)
    }
}
