package com.spadaval.lor.lab

import com.spadaval.lor.data.Sensor
import com.spadaval.lor.data.syncSummary
import com.spadaval.lor.home.TabKind
import com.spadaval.lor.ui.SettingsRoute
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** What the lab's `current` reads from a fixture for the app's own screens. */
class AppScreensTest {
    @Test
    fun homeSettingsReadsTheHiddenAppsAndTabsOfTheFile() {
        val read = readSettings(Fixtures.settingsHomeLayout)
        val file = assertNotNull(read.file)
        assertNull(read.broken)
        assertEquals(listOf("Play Store", "Duolingo", "Kindle", "com.example.oldreader"), file.hidden.map { it.label })
        assertEquals(listOf(true, true, true, false), file.hidden.map { it.installed })
        assertEquals(listOf("Quick dial", "Work", "Travel", "All"), file.tabs.map { it.name })
        assertEquals(listOf(TabKind.QUICK, TabKind.LIST, TabKind.LIST, TabKind.ALL), file.tabs.map { it.kind })
        assertEquals(5, file.tabs[1].apps)
        assertTrue(file.canAddTab)
    }

    @Test
    fun aBrokenFileShowsItsBannerAndNoSections() {
        val read = readSettings(Fixtures.failed)
        assertNull(read.file)
        assertEquals("version: must be 2 (or 1, which is converted), got 3", assertNotNull(read.broken).message)
    }

    @Test
    fun aFirstRunHasTheDefaultTabs() {
        val file = assertNotNull(readSettings(Fixtures.empty).file)
        assertEquals(listOf(TabKind.QUICK, TabKind.ALL), file.tabs.map { it.kind })
        assertTrue(file.hidden.isEmpty())
    }

    @Test
    fun theNamedAppStatesOpenTheirScreens() {
        assertEquals(Opened.SETTINGS to "sensors", Fixtures.sensorsFailed.where.open to Fixtures.sensorsFailed.where.target)
        assertEquals(2, Fixtures.sensorsFailed.phone.sensors.count { !it.allowed })
        assertFalse(Fixtures.sensorsFailed.phone.sync.errors.isEmpty())
        assertEquals(SettingsRoute.DRAWER, SettingsRoute.of(Fixtures.homeSettingsTabs.where.target))
        assertEquals(SettingsRoute.INDEX, SettingsRoute.of(Fixtures.settings.where.target))
    }

    /** Every Settings state names a page that exists; a name no page has would quietly open the index. */
    @Test
    fun everySettingsStateNamesAPage() {
        for (f in Fixtures.all.filter { it.where.open == Opened.SETTINGS }) {
            val target = f.where.target ?: continue
            assertEquals(target, SettingsRoute.of(target).id, f.name)
        }
        assertEquals(SettingsRoute.INDEX, SettingsRoute.of("timer"))
    }

    /** The tile's sheet draws the fixture's timer: running, paused where it stood, or why it can't be read. */
    @Test
    fun theTimerSheetDrawsTheFixturesTimer() {
        val running = LabPanels.timerUi(Fixtures.timerSheet)
        assertEquals("Offline maps spec", running.run?.name)
        assertEquals(48 * 60L, running.run?.seconds(running.nowMs))
        val offline = LabPanels.timerUi(Fixtures.timerSheetOffline)
        assertFalse(offline.read)
        assertEquals("LoR didn't answer. Is Tailscale on?", offline.down)
        val idle = LabPanels.timerUi(Fixtures.timerPicker)
        assertTrue(idle.read)
        assertNull(idle.run)
        // A timer under no intent and with no title has one name everywhere.
        assertEquals("Unlabelled", LabPanels.timerUi(Fixtures.demo.copy(timer = Timer(TimerState.RUNNING))).run?.name)
    }

    /** Home's Timer widget and My Day's card read `/device/home`, as the app's do. */
    @Test
    fun theTimerWidgetReadsHomesReply() {
        val on = LabPanels.ui(Fixtures.timerWidget).lor.timer()
        assertEquals("Offline maps spec", on.run?.name)
        assertFalse(on.run!!.paused)
        val paused = LabPanels.ui(Fixtures.myDayTimer).lor.timer()
        assertTrue(paused.run!!.paused)
        // Paused at 14:40 after starting at 14:12: the clock stands at 28 minutes, whatever the time is now.
        assertEquals(28 * 60L, paused.run!!.seconds(paused.nowMs))
        assertNull(LabPanels.ui(Fixtures.timerWidgetIdle).lor.timer().run)
        // LoR never read and not answering: the card says so; it does not wait.
        val down = LabPanels.ui(Fixtures.myDayOffline).lor.timer()
        assertFalse(down.read)
        assertNotNull(down.down)
        // Still reading for the first time: a wait, with nothing to say yet.
        val loading = LabPanels.ui(Fixtures.loading).lor.timer()
        assertFalse(loading.read)
        assertNull(loading.down)
    }

    /** The Timer widget is a block of the demo layout's first Home page, after Today. */
    @Test
    fun theTimerWidgetIsABlockOfTheLayout() {
        val file = com.spadaval.lor.home.LayoutFile.parse(Fixtures.timerWidget.layout.toString())
        val home = file.current.panelAt(com.spadaval.lor.home.Cell(1, 0)) as com.spadaval.lor.home.Panel.Stack
        assertEquals(listOf("clock", "timer", "apps"), home.blocks.map { it.type })
    }

    @Test
    fun theSyncSummaryNamesWhatWasCollectedAndWhatWaits() {
        assertEquals("Nothing collected; 0 new on the server.", syncSummary(emptyMap(), 0, 0))
        assertEquals(
            "Collected 41 app sessions, 2 calls; 72 new on the server; 3 waiting to upload; backup sent.",
            syncSummary(mapOf(Sensor.APPS to 41, Sensor.CALLS to 2), 72, 3, "backup sent"),
        )
    }
}
