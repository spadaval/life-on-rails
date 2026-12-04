package com.spadaval.lor

import org.junit.Assert.*
import org.junit.Test

class NetworkRecoveryTest {
    @Test fun handoverFlapsAndDuplicateCallbacksScheduleOneRecoveryForTheSurvivingNetwork() {
        var pending = false
        var scheduled = 0
        val recovery = NetworkRecovery<String>({ pending = false }, { scheduled++; pending = true })
        recovery.available("wifi")
        recovery.capabilities("wifi", true)
        recovery.capabilities("wifi", true)
        assertEquals(1, scheduled)
        recovery.available("cell")
        assertFalse(pending)
        recovery.capabilities("cell", true)
        recovery.lost("wifi")
        assertTrue(pending)
        recovery.capabilities("cell", false)
        assertFalse(pending)
        recovery.capabilities("wifi", true)
        assertFalse(pending)
        recovery.capabilities("cell", true)
        recovery.capabilities("cell", true)
        assertTrue(pending)
        assertEquals(3, scheduled)
        recovery.lost("cell")
        assertFalse(pending)
    }
}
