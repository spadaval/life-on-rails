package com.spadaval.lor.agent

import com.spadaval.lor.lab.Fixtures
import com.spadaval.lor.lab.LabPanels
import com.spadaval.lor.lor.LorHome
import com.spadaval.lor.lor.LorTasks
import com.spadaval.lor.lor.myDayTasks
import com.spadaval.lor.lor.tasksEmptyCopy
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
    fun myDayTasksExcludesAgentQueueAndExplainsEmptyCardHonesty() {
        val flaggedTask = LorTasks.Task("t-flag", "Flagged task", null, false, null, null, flagged = true, agent = false, google = false)
        val agentTask = LorTasks.Task("t-agent", "Agent task", null, false, null, null, flagged = false, agent = false, google = false)
        val ownerTask = LorTasks.Task("t-own", "Owner task", null, false, null, null, flagged = false, agent = false, google = false)
        val homeWithBoth = home.copy(
            needsYou = listOf(LorHome.Need("t-flag", "Flagged task", null)),
            agentQueue = listOf(LorHome.AgentTask("t-agent", "Agent task", now - 1.hours, null)),
        )
        val lorUi = LorUi(home = homeWithBoth, state = ServiceState.Ready)
        val allThree = tasks.copy(open = 3, tasks = listOf(flaggedTask, agentTask, ownerTask))
        assertEquals(listOf(ownerTask), myDayTasks(lorUi, allThree))

        // Zero open tasks still says "No open tasks."
        assertEquals("No open tasks.", tasksEmptyCopy(lorUi, tasks.copy(open = 0, tasks = emptyList())))
        // Only a flagged task open: does not say "No open tasks."
        val onlyFlagged = tasks.copy(open = 1, tasks = listOf(flaggedTask))
        assertTrue(myDayTasks(lorUi, onlyFlagged).isEmpty())
        assertEquals("All open tasks are in Needs you above.", tasksEmptyCopy(lorUi, onlyFlagged))
        // Only an agent task open: does not say "No open tasks."
        val onlyAgent = tasks.copy(open = 1, tasks = listOf(agentTask))
        assertTrue(myDayTasks(lorUi, onlyAgent).isEmpty())
        assertEquals("All open tasks are with the agent.", tasksEmptyCopy(lorUi, onlyAgent))
        // Both flagged and agent tasks open, none remaining for My Day's list:
        val bothOnly = tasks.copy(open = 2, tasks = listOf(flaggedTask, agentTask))
        assertTrue(myDayTasks(lorUi, bothOnly).isEmpty())
        assertEquals("All open tasks are in Needs you or with the agent.", tasksEmptyCopy(lorUi, bothOnly))

        // Queuing a flagged task keeps the same ID in needsYou, agentQueue, and tasks: My Day's Needs you owns it exclusively.
        val flaggedAndQueuedHome = home.copy(
            needsYou = listOf(LorHome.Need("t-both", "Flagged and queued", null)),
            agentQueue = listOf(
                LorHome.AgentTask("t-both", "Flagged and queued", now - 1.hours, null),
                LorHome.AgentTask("t-agent", "Agent task", now - 1.hours, null),
            ),
        )
        assertEquals(listOf("t-agent"), agentQueueForAgentPage(flaggedAndQueuedHome).map { it.id })
        val overlapTasks = tasks.copy(
            open = 2,
            tasks = listOf(
                flaggedTask.copy(id = "t-both", agent = true),
                agentTask,
            ),
        )
        assertTrue(myDayTasks(LorUi(home = flaggedAndQueuedHome, state = ServiceState.Ready), overlapTasks).isEmpty())

        // Capped task reply (open > tasks.size): copy scopes to the returned rows rather than claiming ownership of unreturned ones.
        val capped = tasks.copy(open = 101, tasks = listOf(agentTask))
        assertEquals("None of the first 1 open tasks are listed here.", tasksEmptyCopy(lorUi, capped))
    }
}
