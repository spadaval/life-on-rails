package com.spadaval.lor.lor

import com.spadaval.lor.net.DeviceHome
import com.spadaval.lor.net.DevicePeople
import com.spadaval.lor.net.DeviceTasks
import com.spadaval.lor.net.LorReads
import com.spadaval.lor.net.parse
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.time.Instant

@OptIn(ExperimentalCoroutinesApi::class)
class AssistantWritesTest {
    private fun json(name: String) = JSONObject(javaClass.classLoader!!.getResource("lor/$name")!!.readText())
    private val home = DeviceHome.parse(json("home-queue.json"))
    private val tasks = DeviceTasks.parse(json("tasks.json"))
    private val people = DevicePeople.parse(json("people.json"))

    private val workNeeds = LorAssistant.Work(
        id = "w-1",
        title = "Pick deploy window",
        state = WorkState.NEEDS_YOU,
        priority = WorkPriority.HIGH,
        why = "Blocked on schedule",
        updatedAt = Instant.parse("2026-12-16T06:00:00Z"),
        version = 2,
    )
    private val workProposed = workNeeds.copy(id = "w-2", state = WorkState.PROPOSED, version = 1)
    private val workRunning = workNeeds.copy(id = "w-3", state = WorkState.RUNNING, version = 4)

    private fun TestScope.reader(assistantReads: MutableList<Int>) = LorReads(
        backgroundScope,
        fetchHome = { home },
        fetchTasks = { tasks },
        fetchPeople = { people },
        describe = { it.message ?: "?" },
        clock = { testScheduler.currentTime },
        log = {},
        fetchAssistant = {
            assistantReads += 1
            LorAssistant(work = listOf(workNeeds, workProposed, workRunning))
        },
    )

    @Test
    fun workActionDeduplicatesWhileBusyAndRefreshesOnSuccess() = runTest {
        val readsCount = mutableListOf<Int>()
        val r = reader(readsCount)
        val sent = mutableListOf<AssistantAction>()
        val gate = CompletableDeferred<Unit>()
        val w = AssistantWrites(
            backgroundScope,
            r,
            send = { action -> sent += action; gate.await() },
            describe = { it.message ?: "?" },
            log = {},
        )

        w.act(workProposed, AssistantAction.Approve(workProposed.id, workProposed.version))
        // Second tap while busy is ignored.
        w.act(workProposed, AssistantAction.Dismiss(workProposed.id, workProposed.version))
        runCurrent()
        assertTrue(workProposed.id in w.busy)
        assertEquals(1, sent.size)

        gate.complete(Unit)
        runCurrent()
        assertFalse(workProposed.id in w.busy)
        assertNull(w.failures[workProposed.id])
        assertEquals(1, readsCount.size)
    }

    @Test
    fun disallowsInvalidTransitionBeforeNetworkCall() = runTest {
        val readsCount = mutableListOf<Int>()
        val r = reader(readsCount)
        val sent = mutableListOf<AssistantAction>()
        val w = AssistantWrites(backgroundScope, r, send = { sent += it }, describe = { it.message ?: "?" }, log = {})

        w.act(workRunning, AssistantAction.Priority(workRunning.id, workRunning.version, WorkPriority.LOW))
        runCurrent()
        assertTrue(sent.isEmpty())
        assertTrue(w.failures[workRunning.id]!!.contains("running"))
    }

    @Test
    fun answerClearsDraftOnSuccessAndKeepsDraftOnFailure() = runTest {
        val readsCount = mutableListOf<Int>()
        val r = reader(readsCount)
        var fail = true
        val sent = mutableListOf<AssistantAction>()
        val w = AssistantWrites(
            backgroundScope,
            r,
            send = { action ->
                sent += action
                if (fail) throw IllegalStateException("Work item changed (version conflict)")
            },
            describe = { it.message ?: "?" },
            log = {},
        )

        w.editAnswer(workNeeds.id, "Run tonight at 2 AM")
        w.act(workNeeds, AssistantAction.Answer(workNeeds.id, workNeeds.version, "Run tonight at 2 AM"))
        runCurrent()
        assertEquals("Run tonight at 2 AM", w.answerDrafts[workNeeds.id])
        assertEquals("Work item changed (version conflict)", w.failures[workNeeds.id])
        // Failure still refreshes assistant so updated version arrives cleanly.
        assertEquals(1, readsCount.size)

        fail = false
        w.act(workNeeds, AssistantAction.Answer(workNeeds.id, 3, "Run tonight at 2 AM"))
        runCurrent()
        assertNull(w.answerDrafts[workNeeds.id])
        assertNull(w.failures[workNeeds.id])
        assertEquals(2, readsCount.size)
    }

    @Test
    fun sendPreservesDraftOnFailureAndClearsOnSuccessWithReplyTo() = runTest {
        val readsCount = mutableListOf<Int>()
        val r = reader(readsCount)
        var fail = true
        val sent = mutableListOf<AssistantAction>()
        val w = AssistantWrites(
            backgroundScope,
            r,
            send = { action ->
                sent += action
                if (fail) throw IllegalStateException("Offline")
            },
            describe = { it.message ?: "?" },
            log = {},
        )

        w.selectReplyTo("m-3")
        w.editDraft("  Go with option B  ")
        w.sendMessage()
        runCurrent()
        assertEquals("  Go with option B  ", w.draft)
        assertEquals("m-3", w.replyToId)
        assertEquals("Offline", w.failures[AssistantUi.SEND_KEY])

        fail = false
        w.sendMessage()
        runCurrent()
        assertEquals("", w.draft)
        assertNull(w.replyToId)
        assertNull(w.failures[AssistantUi.SEND_KEY])
        assertEquals(AssistantAction.Send("Go with option B", replyTo = "m-3"), sent.last())
        assertEquals(1, readsCount.size)
    }

    @Test
    fun markReadPostsLatestIdInvokesCallbackAndRefreshes() = runTest {
        val readsCount = mutableListOf<Int>()
        val r = reader(readsCount)
        val sent = mutableListOf<AssistantAction>()
        val cleared = mutableListOf<String>()
        val w = AssistantWrites(
            backgroundScope,
            r,
            send = { sent += it },
            describe = { it.message ?: "?" },
            log = {},
            onMarkedRead = { cleared += it },
        )

        w.markRead("m-42")
        runCurrent()
        assertEquals(listOf(AssistantAction.Read("m-42")), sent)
        assertEquals(listOf("m-42"), cleared)
        assertEquals(1, readsCount.size)
    }
}
