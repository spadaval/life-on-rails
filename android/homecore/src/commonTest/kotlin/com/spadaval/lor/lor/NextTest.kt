package com.spadaval.lor.lor

import com.spadaval.lor.lab.DemoDay
import com.spadaval.lor.lab.Parts
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/** lor-4s3y: My Day reads the suggestion and the running project's context from `/device/home`, and says a length only as known. */
class NextTest {
    private fun pick(length: DayFocus.Suggestion.Length?, fits: Boolean?) =
        DayFocus.Suggestion.Pick(intentId = "i", title = "t", kind = "task", length = length, fits = fits, reason = "r")

    @Test fun aLengthIsSaidAsKnownAndOnlyAnEstimateFits() {
        assertEquals("1h estimated, fits", pick(DayFocus.Suggestion.Length(60, "estimate"), true).lengthLine)
        assertEquals("About 40m, a guess from past sessions", pick(DayFocus.Suggestion.Length(40, "guess"), null).lengthLine)
        assertEquals("Length unknown", pick(null, null).lengthLine)
    }

    @Test fun theDemoDayCarriesASuggestionAndTheRunningDayAContext() {
        val idle = LorReplies.home(Parts.obj(DemoDay.home)).focus!!
        val s = assertNotNull(idle.suggestion)
        assertNotNull(s.pick)
        assertNull(idle.context)
        val running = LorReplies.home(Parts.homeOnProject())
        assertNotNull(running.day.running)
        val c = assertNotNull(running.focus?.context)
        assertEquals("Offline maps", c.project?.title)
        assertEquals(c.openCount, c.open.size)
        assertEquals(listOf("demo-thread-tiles"), c.threads.map { it.id })
        assertNull(running.focus?.suggestion)
    }

    @Test fun anOlderServerWithoutThemStillReads() {
        val focus = DayFocus.read("""{"counted":0,"goals":[],"habits":[],"recent":[]}""")
        assertNull(focus.suggestion)
        assertNull(focus.context)
    }
}
