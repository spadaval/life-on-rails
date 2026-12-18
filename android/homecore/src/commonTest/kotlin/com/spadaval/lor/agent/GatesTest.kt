package com.spadaval.lor.agent

import com.spadaval.lor.lab.Fixtures
import com.spadaval.lor.lab.LabPanels
import com.spadaval.lor.lor.LorHome
import com.spadaval.lor.lor.LorTasks
import com.spadaval.lor.lor.myDayTasks
import com.spadaval.lor.lor.DayFocus
import com.spadaval.lor.lor.personalNext
import com.spadaval.lor.t3.T3Thread
import com.spadaval.lor.t3.ThreadState
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.days
import kotlin.time.Duration.Companion.hours
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlin.time.Instant

/** What each page says about its service (lor-r36x): one card, one banner, or nothing. */
class GatesTest {
    private val now = Instant.parse("2026-11-17T20:00:00Z")
    private val home = LorHome(
        now - 2.hours, "America/New_York", one = null, needsYou = emptyList(),
        day = LorHome.Day(now - 8.hours, now + 4.hours, 0.3, running = null, events = emptyList()),
    )
    private val tasks = LorTasks(now, "America/New_York", LocalDate(2026, 11, 17), open = 0, tasks = emptyList(), doneToday = emptyList())
    private val thread = T3Thread("t", "A thread", "p", "p", ThreadState.IDLE, "2026-11-17T19:00:00Z", null, emptyList())

    @Test
    fun myDayWithNothingReadIsOneCardNamedForWhatIsWrong() {
        for (state in listOf(ServiceState.Unconfigured, ServiceState.AuthRequired, ServiceState.Offline)) {
            assertEquals(PageGate.Blocked(state), Gates.lor(LorUi(state = state)))
        }
        // The first read is still under way: a wait, not a complaint.
        assertEquals(PageGate.Loading, Gates.lor(LorUi()))
    }

    @Test
    fun myDayWithAnOldReplyIsABannerDatedByThatReply() {
        assertEquals(PageGate.Stale(home.now), Gates.lor(LorUi(home = home, state = ServiceState.Offline)))
        assertEquals(PageGate.Stale(home.now), Gates.lor(LorUi(home = home, state = ServiceState.AuthRequired)))
        assertEquals(PageGate.Open, Gates.lor(LorUi(home = home, state = ServiceState.Ready)))
        // Read before in this process and being read again: nothing is wrong yet.
        assertEquals(PageGate.Open, Gates.lor(LorUi(home = home)))
    }

    @Test
    fun aListThatFailedAfterHomeWasReadIsCoveredByTheSameBanner() {
        val at = now - 3.hours
        val behind = LorUi(home = home, state = ServiceState.Ready, tasks = Kept(tasks, ServiceState.Offline, at = at))
        assertEquals(PageGate.Stale(at), Gates.lor(behind))
        // A list never read has no section on the page, so nothing is said about it.
        assertEquals(PageGate.Open, Gates.lor(LorUi(home = home, state = ServiceState.Ready, tasks = Kept(null, ServiceState.Offline))))
    }

    @Test
    fun theAgentPageIsOneCardUntilT3HasListedSomething() {
        assertEquals(PageGate.Blocked(ServiceState.Unconfigured), Gates.t3(T3Ui(T3Link.NOT_PAIRED)))
        assertEquals(PageGate.Blocked(ServiceState.AuthRequired), Gates.t3(T3Ui(T3Link.REJECTED)))
        assertEquals(PageGate.Blocked(ServiceState.Offline), Gates.t3(T3Ui(T3Link.RETRYING)))
        assertEquals(PageGate.Loading, Gates.t3(T3Ui(T3Link.CONNECTING)))
        assertEquals(PageGate.Open, Gates.t3(T3Ui(T3Link.LIVE, loaded = true)))
    }

    @Test
    fun theAgentPageKeepsWhatT3ListedUnderABannerWhileItRetries() {
        val seen = now - 40.minutes
        assertEquals(PageGate.Stale(seen), Gates.t3(T3Ui(T3Link.RETRYING, threads = listOf(thread), seenAt = seen)))
        assertEquals(PageGate.Open, Gates.t3(T3Ui(T3Link.CONNECTING, threads = listOf(thread))))
        // A revoked pairing shows nothing of what it listed before.
        assertEquals(PageGate.Blocked(ServiceState.AuthRequired), Gates.t3(T3Ui(T3Link.REJECTED, threads = listOf(thread))))
    }

    @Test
    fun eachCardHasOneActionAndSettingsIsWherePairingIs() {
        assertEquals("Open Settings" to GateAction.SETTINGS, Gates.lorCopy(ServiceState.Unconfigured).let { it.action to it.does })
        assertEquals("Open Settings" to GateAction.SETTINGS, Gates.lorCopy(ServiceState.AuthRequired).let { it.action to it.does })
        assertEquals("Retry" to GateAction.RETRY, Gates.lorCopy(ServiceState.Offline).let { it.action to it.does })
        assertEquals("Pair with T3" to GateAction.SETTINGS, Gates.t3Copy(ServiceState.Unconfigured).let { it.action to it.does })
        assertEquals("Pair with T3" to GateAction.SETTINGS, Gates.t3Copy(ServiceState.AuthRequired).let { it.action to it.does })
        assertEquals("Retry" to GateAction.RETRY, Gates.t3Copy(ServiceState.Offline).let { it.action to it.does })
    }

    /** Nothing a gate or a block's line says is a status code, a JSON body or an exception's name. */
    @Test
    fun noGateWordingIsMachineText() {
        val down = listOf(ServiceState.Unconfigured, ServiceState.AuthRequired, ServiceState.Offline)
        val words = down.flatMap { s ->
            listOf(Gates.lorCopy(s), Gates.t3Copy(s)).flatMap { listOf(it.title, it.body, it.action) } + Gates.lorLine(s) + Gates.t3Line(s)
        }
        for (w in words) assertFalse(Regex("""\d{3}|[{}\[\]]|Exception|HTTP|JSON|timeout""").containsMatchIn(w), w)
    }

    @Test
    fun theBannerSaysHowOldInTheLargestUnit() {
        assertEquals("Last updated just now", Gates.banner(now - 20.seconds, now))
        assertEquals("Last updated 5m ago", Gates.banner(now - 5.minutes, now))
        assertEquals("Last updated 2h ago", Gates.banner(now - 2.hours, now))
        assertEquals("Last updated 47h ago", Gates.banner(now - 47.hours, now))
        assertEquals("Last updated 3d ago", Gates.banner(now - 3.days, now))
        assertEquals("Not up to date", Gates.banner(null, now))
    }

    @Test
    fun theNamedFixturesAreTheGatesTheirNamesSay() {
        fun lor(f: com.spadaval.lor.lab.Fixture) = Gates.lor(LabPanels.ui(f).lor)
        fun t3(f: com.spadaval.lor.lab.Fixture) = Gates.t3(LabPanels.ui(f).t3)
        assertEquals(PageGate.Open, lor(Fixtures.myDay))
        assertEquals(PageGate.Blocked(ServiceState.Unconfigured), lor(Fixtures.myDayUnconfigured))
        assertEquals(PageGate.Blocked(ServiceState.AuthRequired), lor(Fixtures.myDaySignedOut))
        assertEquals(PageGate.Blocked(ServiceState.Offline), lor(Fixtures.myDayOffline))
        assertEquals("Last updated 2h ago", assertIs<PageGate.Stale>(lor(Fixtures.myDayStale)).let { Gates.banner(it.since, LabPanels.ui(Fixtures.myDayStale).lor.now) })
        assertEquals(PageGate.Blocked(ServiceState.Unconfigured), t3(Fixtures.agentUnpaired))
        assertEquals(PageGate.Blocked(ServiceState.AuthRequired), t3(Fixtures.agentSignedOut))
        assertEquals(PageGate.Blocked(ServiceState.Offline), t3(Fixtures.agentOffline))
        assertEquals("Last updated 40m ago", assertIs<PageGate.Stale>(t3(Fixtures.agentT3Stale)).let { Gates.banner(it.since, LabPanels.ui(Fixtures.agentT3Stale).lor.now) })
        assertEquals(PageGate.Open, t3(Fixtures.agentWaiting))
        // A first start has no LoR address and no pairing.
        assertEquals(PageGate.Blocked(ServiceState.Unconfigured), lor(Fixtures.empty))
        assertEquals(PageGate.Blocked(ServiceState.Unconfigured), t3(Fixtures.empty))
        assertTrue(LabPanels.ui(Fixtures.loading).lor.state == null)
    }

    @Test
    fun emptyT3SnapshotRemainsStaleAcrossReconnectFailures() {
        val seen = now - 10.minutes
        // Delivered an empty snapshot (0 threads), then reconnect cleared loaded and failed: banner, not first-load gate.
        assertEquals(PageGate.Stale(seen), Gates.t3(T3Ui(T3Link.RETRYING, loaded = false, threads = emptyList(), seenAt = seen)))
        assertEquals(PageGate.Open, Gates.t3(T3Ui(T3Link.CONNECTING, loaded = false, threads = emptyList(), seenAt = seen)))
        // Fresh or replaced pairing resets seenAt to null: first-load offline gate returns.
        assertEquals(PageGate.Blocked(ServiceState.Offline), Gates.t3(T3Ui(T3Link.RETRYING, loaded = false, threads = emptyList(), seenAt = null)))
    }

    @Test
    fun theDayCountsOnlyItsOwnRowsAndNeverCountsPastTheServerCap() {
        val owner = LorTasks.Task("mine", "Personal", null, false, null, null, flagged = false, agent = false, google = false)
        val flag = owner.copy(id = "flag", flagged = true)
        val queued = owner.copy(id = "queued")
        val delegated = owner.copy(id = "outside-queue", agent = true)
        val done = owner.copy(id = "done")
        val ui = LorUi(home = home.copy(
            needsYou = listOf(LorHome.Need(flag.id, "Flag", null)),
            agentQueue = listOf(LorHome.AgentTask(queued.id, "Queued", now, null)),
        ))
        val mixed = tasks.copy(open = 4, tasks = listOf(queued, delegated, flag, owner),
            doneToday = listOf(done, delegated.copy(id = "other-done")))
        val day = myDayTasks(ui, mixed)
        assertEquals(listOf(owner), day.rows.tasks)
        assertEquals(listOf(done), day.rows.doneToday)
        assertEquals("1 open", day.count)
        assertEquals("0 open", myDayTasks(ui.copy(done = mapOf(owner.id to true)), mixed).count)
        assertEquals("2 open", myDayTasks(ui.copy(done = mapOf(done.id to false)), mixed).count)
        assertEquals(null, myDayTasks(ui, mixed.copy(open = 101)).count)
        assertEquals("No open tasks for you.", myDayTasks(ui, tasks).empty)
        assertEquals("See Needs you for flagged tasks.", myDayTasks(ui, tasks.copy(open = 1, tasks = listOf(flag))).empty)
        val onlyDelegated = tasks.copy(open = 2, tasks = listOf(queued, delegated))
        assertEquals("No open tasks for you.", myDayTasks(ui, onlyDelegated).empty)
        assertEquals("No personal tasks in this part of the list.", myDayTasks(ui, onlyDelegated.copy(open = 101)).empty)
        // An explicit owner flag keeps Done and Seen on My Day even if the same task was queued.
        val overlap = ui.home!!.copy(needsYou = listOf(LorHome.Need(queued.id, "Flagged", null)))
        assertTrue(agentQueueForAgentPage(overlap).isEmpty())
        assertTrue(myDayTasks(ui.copy(home = overlap), onlyDelegated).rows.tasks.isEmpty())
    }

    @Test
    fun aRunningProjectOnlyOffersPersonalNextSteps() {
        val ui = LabPanels.ui(Fixtures.myDayProject).lor
        val context = ui.home!!.focus!!.context!!
        assertTrue(context.open.any { it.agent && it.id == context.nextStep?.taskId })
        assertEquals(null, context.personalNext(ui))
        val step = DayFocus.Context.Step("Pick up the parcel", "mine")
        val withStep = context.copy(nextStep = step, open = listOf(DayFocus.Context.Open("mine", step.text)))
        assertEquals(step, withStep.personalNext(ui))
        assertEquals(null, withStep.copy(open = emptyList()).personalNext(ui))
        val written = step.copy(taskId = null)
        assertEquals(written, context.copy(nextStep = written).personalNext(ui))
    }

    @Test
    fun assistantWorkCannotLightTheDayInboxAndStaleCountsStayHidden() {
        val ui = LabPanels.ui(Fixtures.appToday).lor
        val data = ui.assistant.value!!
        assertEquals(1, data.needsYouCount)
        assertEquals(1, ui.unreadMessages)
        assertEquals(0, ui.copy(assistant = ui.assistant.copy(value = data.copy(unread = 0))).unreadMessages)
        assertEquals(0, ui.copy(assistant = ui.assistant.copy(state = ServiceState.Offline)).unreadMessages)
        assertEquals(0, ui.copy(assistant = ui.assistant.copy(current = false)).unreadMessages)
    }
}
