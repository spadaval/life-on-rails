package com.spadaval.lor.sync

import com.spadaval.lor.data.Sensor
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** A pass leaves a sensor Android doesn't allow alone, and says nothing of it (lor-q5rj). */
class SyncSkipTest {
    @Test
    fun aSensorNotAllowedYetIsPassedOverWithoutAnError() = runTest {
        val errors = mutableListOf<String>()
        var collected = 0
        val count = collectIfAllowed(Sensor.CALLS, enabled = true, permitted = { false }, errors) { collected++; 3 }
        assertNull(count)
        assertEquals(0, collected)
        assertEquals(emptyList<String>(), errors)
    }

    @Test
    fun aSensorSwitchedOffIsNotEvenAskedAbout() = runTest {
        val errors = mutableListOf<String>()
        var asked = 0
        assertNull(collectIfAllowed(Sensor.LOCATION, enabled = false, permitted = { asked++; true }, errors) { 1 })
        assertEquals(0, asked)
        assertEquals(emptyList<String>(), errors)
    }

    @Test
    fun anAllowedSensorCollectsAndARealFailureIsStillAnError() = runTest {
        val errors = mutableListOf<String>()
        assertEquals(7, collectIfAllowed(Sensor.TEXTS, enabled = true, permitted = { true }, errors) { 7 })
        assertEquals(emptyList<String>(), errors)
        assertNull(collectIfAllowed(Sensor.TEXTS, enabled = true, permitted = { true }, errors) { throw IllegalStateException("provider is gone") })
        assertNull(collectIfAllowed(Sensor.CALLS, enabled = true, permitted = { true }, errors) { throw SecurityException("READ_CALL_LOG") })
        assertEquals(listOf("Texts: provider is gone", "Calls: permission denied (READ_CALL_LOG)"), errors)
    }
}
