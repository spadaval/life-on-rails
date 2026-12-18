package com.spadaval.lor.lab

import com.spadaval.lor.agent.AgentQueue
import com.spadaval.lor.agent.Tap
import com.spadaval.lor.quicksend.CaptureMode
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** The lab's quick-send sheet draws T3's projects as the fixture lists them, as the app draws `shell.projects` (review lor-rgx4, finding 1). */
class LabPanelsTest {
    @Test
    fun reviewingInT3DoesNotResolveThePendingRequest() {
        val f = Fixtures.agentWaiting
        var ui = LabPanels.ui(f)
        val on = LabPanels.actions(f, { ui }, { ui = it })
        val approval = AgentQueue.cards(ui.t3.threads, ui.t3.answered, ui.lor.now).first()
        on.openThread(approval.request!!.threadId, Tap.CARD)
        assertEquals("Lab · Open T3 thread t-approve", ui.notice)
        assertTrue(ui.t3.answered.isEmpty())
        on.deny(approval)
        assertEquals(setOf("r-approve"), ui.t3.answered)
    }

    @Test
    fun demoDoesNotGiveAnUnlinkedTaskTheSameNameAsARunningTurn() {
        val ui = LabPanels.ui(Fixtures.agentWaiting)
        val running = AgentQueue.running(ui.t3.threads)
        val queued = ui.lor.home!!.agentQueue.filter { it.queuedAt != null && it.thread == null }
        assertTrue(running.isNotEmpty() && queued.isNotEmpty())
        assertTrue(queued.none { task -> running.any { it.title == task.title } })
    }

    @Test
    fun theSheetsProjectsAreTheFixtures() {
        val maps = Fixtures.empty.copy(t3 = T3(T3Status.LIVE, projects = mapOf("p-maps" to "Maps")), where = Where(open = Opened.QUICK_SEND))
        val sheet = LabPanels.sheet(maps)
        // A project with no thread is there, and no Inbox the server doesn't have.
        assertEquals(mapOf("p-maps" to "Maps"), sheet.projects)
        assertTrue(sheet.loaded)

        val none = LabPanels.sheet(Fixtures.empty.copy(t3 = T3(T3Status.LIVE), where = Where(open = Opened.QUICK_SEND)))
        assertEquals(emptyMap(), none.projects)
    }

    @Test
    fun eachThreadIsUnderTheProjectItsTitleNames() {
        val sheet = LabPanels.sheet(Fixtures.demo.copy(where = Where(open = Opened.QUICK_SEND)))
        assertEquals(Fixtures.demo.t3.projects, sheet.projects)
        assertEquals("p-field", sheet.threads["t-tiles"])
    }

    /** Quick Capture opens on the kind the state names: Ask Agent unless it says Task or Note (lor-r36x). */
    @Test
    fun theSheetOpensOnTheKindTheStateNames() {
        assertEquals(CaptureMode.ASK, LabPanels.sheet(Fixtures.quickCapture).mode)
        assertEquals(CaptureMode.TASK, LabPanels.sheet(Fixtures.quickCaptureTask).mode)
        assertEquals("Renew the car registration", LabPanels.sheet(Fixtures.quickCaptureTask).initial)
        assertEquals(CaptureMode.NOTE, LabPanels.sheet(Fixtures.demo.copy(where = Where(open = Opened.QUICK_SEND, target = "note"))).mode)
    }

    /** The three kinds, in the chips' order, in plain words: none of the old sheet's phrasing. */
    @Test
    fun theKindsAreTaskNoteAndAskAgent() {
        assertEquals(listOf("Task", "Note", "Ask Agent"), CaptureMode.entries.map { it.label })
        assertEquals(listOf("task", "note", null), CaptureMode.entries.map { it.wire })
        for (m in CaptureMode.entries) for (w in listOf(m.hint, m.send, m.goes.orEmpty())) {
            assertTrue("@" !in w && "goes with it" !in w, w)
        }
    }
}
