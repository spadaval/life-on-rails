package com.spadaval.lor.ui

import com.spadaval.lor.agent.T3Link
import com.spadaval.lor.data.OsGrant
import com.spadaval.lor.data.Sensor
import com.spadaval.lor.data.SensorState
import com.spadaval.lor.home.HomeLook
import com.spadaval.lor.home.LorReach
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Settings' index lines and the sensors' one state (lor-q5rj). */
class SettingsStatusTest {
    /** One truthful state from the switch in LoR and what Android grants: only a sensor that collects shows on. */
    @Test
    fun aSensorHasOneStateFromItsSwitchAndItsGrant() {
        assertEquals(SensorState.OFF, SensorState.of(false, OsGrant.FULL))
        assertEquals(SensorState.OFF, SensorState.of(false, OsGrant.NONE))
        assertEquals(SensorState.NEEDS_PERMISSION, SensorState.of(true, OsGrant.NONE))
        assertEquals(SensorState.LIMITED, SensorState.of(true, OsGrant.PARTIAL))
        assertEquals(SensorState.ACTIVE, SensorState.of(true, OsGrant.FULL))
        assertEquals(listOf(false, false, true, true), listOf(SensorState.OFF, SensorState.NEEDS_PERMISSION, SensorState.LIMITED, SensorState.ACTIVE).map { it.collects })
    }

    /** A fresh install: on in LoR by default and nothing granted is Needs permission, switch off; nothing reads Active. */
    @Test
    fun aFreshInstallShowsNoSensorOnThatCollectsNothing() {
        val on = Sensor.entries.associateWith { it.defaultOn }
        val access = Sensor.entries.associateWith { SensorAccess(if (it == Sensor.LAUNCHES) OsGrant.FULL else OsGrant.NONE, "") }
        val ui = SensorsUi(on = on, access = access)
        for (s in Sensor.entries) {
            val state = ui.state(s)!!
            when {
                s == Sensor.LAUNCHES -> assertEquals(SensorState.ACTIVE, state)
                s.defaultOn -> assertEquals(SensorState.NEEDS_PERMISSION, state, s.key)
                else -> assertEquals(SensorState.OFF, state, s.key)
            }
            if (s != Sensor.LAUNCHES) assertFalse(state.collects, s.key)
        }
        assertEquals("1 active · 4 needs permission · 2 off", SettingsStatus.sensors(ui.states))
    }

    /** Until Android's grant is read, a sensor that is on has no state: its row says Checking and takes no tap. */
    @Test
    fun aSensorWhoseGrantIsUnreadHasNoStateYet() {
        val ui = SensorsUi(on = mapOf(Sensor.HEALTH to true, Sensor.LOCATION to false))
        assertNull(ui.state(Sensor.HEALTH))
        assertEquals(SensorState.OFF, ui.state(Sensor.LOCATION))
        assertEquals("Checking…", SettingsStatus.sensors(emptyList()))
    }

    @Test
    fun theLorLineSaysWhereItIsAndWhetherItAnswers() {
        assertEquals("No address set", SettingsStatus.lor("", false, null))
        assertEquals("lor.example.com · Cloudflare Access · connected", SettingsStatus.lor("https://lor.example.com", true, LorReach.Reached))
        assertEquals("10.0.2.2:3857 · can't connect", SettingsStatus.lor("http://10.0.2.2:3857/", false, LorReach.Failed("refused")))
        assertEquals("10.0.2.2:3857 · checking…", SettingsStatus.lor("http://10.0.2.2:3857", false, LorReach.Checking))
    }

    @Test
    fun theT3LineSaysThePairingAndTheConnection() {
        assertEquals("Not paired", SettingsStatus.t3(T3Link.NOT_PAIRED, ""))
        assertEquals("Paired with t3.example.com · connected", SettingsStatus.t3(T3Link.LIVE, "https://t3.example.com"))
        assertEquals("Paired with t3.example.com · not answering", SettingsStatus.t3(T3Link.RETRYING, "https://t3.example.com"))
        assertEquals("Pairing refused. Pair again", SettingsStatus.t3(T3Link.REJECTED, "https://t3.example.com"))
    }

    @Test
    fun theBackupLineSaysWhatIsMissing() {
        assertEquals("Off", SettingsStatus.backup("", false))
        assertEquals("Token set, no address", SettingsStatus.backup("", true))
        assertEquals("192.168.1.10:3850 · no token", SettingsStatus.backup("http://192.168.1.10:3850", false))
        assertEquals("Uploads to 192.168.1.10:3850", SettingsStatus.backup("http://192.168.1.10:3850", true))
    }

    @Test
    fun theLauncherLinesReadTheLook() {
        val look = HomeLook(labels = false, iconSize = 56)
        assertEquals("4 columns · no labels · 56 dp icons", SettingsStatus.homeLayout(look, wide = false))
        assertEquals("5 columns · no labels · 56 dp icons", SettingsStatus.homeLayout(look, wide = true))
        assertEquals("6 tabs, sorted from your apps", SettingsStatus.drawer(6, sortsItself = true))
        assertEquals("4 tabs", SettingsStatus.drawer(4, sortsItself = false))
        assertEquals("Apps' own icons", SettingsStatus.icons(null, themed = false))
        assertEquals("Arcticons · themed", SettingsStatus.icons("Arcticons", themed = true))
    }

    /** A dot marks only the rows that ask for something. */
    @Test
    fun onlyRowsThatAskForSomethingGetADot() {
        assertEquals(emptySet(), SettingsStatus.attention("https://lor.example.com", LorReach.Reached, T3Link.LIVE, listOf(SensorState.ACTIVE, SensorState.LIMITED, SensorState.OFF)))
        assertEquals(
            setOf(SettingsRoute.LOR, SettingsRoute.T3, SettingsRoute.SENSORS),
            SettingsStatus.attention("", null, T3Link.NOT_PAIRED, listOf(SensorState.NEEDS_PERMISSION)),
        )
        // Checking, or T3 not answering, is not something Settings can fix: no dot.
        assertEquals(emptySet(), SettingsStatus.attention("https://lor.example.com", LorReach.Checking, T3Link.RETRYING, emptyList()))
        assertTrue(SettingsRoute.LOR in SettingsStatus.attention("https://lor.example.com", LorReach.Failed("x"), T3Link.LIVE, emptyList()))
    }

    @Test
    fun aRouteIsNamedByItsIdAndAnUnknownNameIsTheIndex() {
        for (r in SettingsRoute.entries) assertEquals(r, SettingsRoute.of(r.id))
        assertEquals(SettingsRoute.INDEX, SettingsRoute.of(null))
        assertEquals(SettingsRoute.INDEX, SettingsRoute.of("sensors-tab"))
        assertEquals(SettingsRoute.entries.size, SettingsRoute.entries.map { it.id }.toSet().size)
    }
}
