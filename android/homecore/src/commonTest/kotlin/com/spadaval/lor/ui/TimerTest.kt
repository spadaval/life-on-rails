package com.spadaval.lor.ui

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** The timer's picker rows, its one name for no name, and its clock (lor-q5rj). */
class TimerTest {
    private val spec = TimerIntent("i-spec", "Offline maps spec")
    private val run = TimerIntent("i-run", "Morning run", "habit")
    private val guide = TimerIntent("i-guide", "Field guide", "project")
    private val spanish = TimerIntent("i-spanish", "Spanish", "goal")
    // `recent` carries no type; `intents` does.
    private val choices = TimerChoices(recent = listOf(spec, run.copy(type = "")), all = listOf(spec.copy(type = "task"), run, guide, spanish))

    /** Nothing typed: Unlabelled, the recent ones, then the rest with none listed twice. */
    @Test
    fun withNothingTypedTheRowsAreUnlabelledRecentThenTheRest() {
        val rows = choices.rows("  ")
        assertTrue(rows.unlabelled)
        assertEquals(listOf("i-spec", "i-run"), rows.recent.map { it.id })
        assertEquals(listOf("i-guide", "i-spanish"), rows.rest.map { it.id })
    }

    /** Typed: one list of every match, those that start with it first, each with its type from the full list. */
    @Test
    fun typingSearchesEveryIntentAndPutsWhatStartsWithItFirst() {
        val rows = choices.rows("sp")
        assertEquals(listOf("i-spanish", "i-spec"), rows.rest.map { it.id })
        assertEquals(listOf("goal", "task"), rows.rest.map { it.type })
        assertTrue(rows.recent.isEmpty())
        assertFalse(rows.unlabelled)
        assertEquals(listOf("i-run"), choices.rows("MORN").rest.map { it.id })
    }

    /** Unlabelled is found by its own name, and a search nothing matches is empty, not a list of everything. */
    @Test
    fun unlabelledIsFoundByItsNameAndNothingMatchesNothing() {
        assertTrue(choices.rows("unlab").unlabelled)
        assertTrue(choices.rows("zzz").isEmpty)
        assertFalse(choices.rows("").isEmpty)
        assertFalse(TimerChoices().rows("").isEmpty)
    }

    /** One name for a timer under no intent and with no title, the server's `runningName`. */
    @Test
    fun aTimerWithNoNameIsUnlabelled() {
        assertEquals("Unlabelled", RunningTimer(null, null, 0).name)
        assertEquals("Reading", RunningTimer(null, "Reading", 0).name)
        assertEquals("Dentist", RunningTimer("Uncategorized", "Dentist", 0).name)
        assertEquals("Spanish", RunningTimer("Spanish", "Lesson 4", 0).name)
        assertEquals("Unlabelled", Timers.UNLABELLED)
    }

    /** A paused timer's clock stands where it was paused; a running one counts to now, never below zero. */
    @Test
    fun aPausedTimersClockStands() {
        assertEquals(90, TimerRun("x", 0).seconds(90_000))
        assertEquals(60, TimerRun("x", 0, pausedAtMs = 60_000).seconds(900_000))
        assertTrue(TimerRun("x", 0, pausedAtMs = 60_000).paused)
        assertEquals(0, TimerRun("x", 5_000).seconds(1_000))
        assertEquals("1h 02m", elapsed(3725))
        assertEquals("4m 05s", elapsed(245))
    }
}
