package com.spadaval.lor.lor

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** The server owns day boundaries, counted seconds and seven-day totals. */
@Serializable
data class DayFocus(
    val counted: Int,
    val goals: List<Goal>,
    val habits: List<Habit>,
    val recent: List<Session>,
) {
    @Serializable data class Goal(val id: String, val title: String, val hours: Double, val target: Double?)
    @Serializable data class Habit(val id: String, val title: String, val today: Int, val logged: Int, val evidence: String?, val cadence: String?)
    @Serializable data class Session(val id: String, val title: String, val intent: String?, val note: String?, val start: String, val end: String)

    companion object {
        private val wire = Json { ignoreUnknownKeys = true }
        fun read(text: String): DayFocus = wire.decodeFromString(text)
    }
}
