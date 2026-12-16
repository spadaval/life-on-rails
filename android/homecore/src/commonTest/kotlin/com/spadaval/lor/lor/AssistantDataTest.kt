package com.spadaval.lor.lor

import com.spadaval.lor.agent.Gates
import com.spadaval.lor.agent.Kept
import com.spadaval.lor.agent.LorUi
import com.spadaval.lor.agent.PageGate
import com.spadaval.lor.agent.ServiceState
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Instant

/** Contract tests for `/device/assistant` parsing, state transitions, wire JSON, gates, and notification planning. */
class AssistantDataTest {
    private val sampleJson = """
        {
          "work": [
            {
              "id": "w-needs",
              "title": "Pick database backup window",
              "state": "needs_you",
              "priority": "high",
              "why": "Nightly triage found an unanswered question in thread t-1.",
              "source_thread": "t-1",
              "source_link": "/tasks/t-1",
              "project": "life-on-rails",
              "result": null,
              "worker_thread": null,
              "updated_at": "2026-12-16T06:00:00Z",
              "version": 3
            },
            {
              "id": "w-prop",
              "title": "Follow up on flight refund",
              "state": "proposed",
              "priority": "normal",
              "why": "Airline reply arrived 3 days ago with no follow-up.",
              "source_thread": null,
              "source_link": "https://mail.example/msg/42",
              "project": null,
              "result": null,
              "worker_thread": null,
              "updated_at": "2026-12-16T05:30:00Z",
              "version": 1
            },
            {
              "id": "w-run",
              "title": "Refactor sensor sync retry",
              "state": "running",
              "priority": "high",
              "why": "Approved by owner.",
              "source_thread": "t-2",
              "source_link": null,
              "project": "life-on-rails",
              "result": null,
              "worker_thread": "t-worker-9",
              "updated_at": "2026-12-16T06:10:00Z",
              "version": 4
            },
            {
              "id": "w-done",
              "title": "Summarize weekly calendar",
              "state": "done",
              "priority": "low",
              "why": "Weekly prep.",
              "source_thread": null,
              "source_link": null,
              "project": null,
              "result": "Posted summary to inbox.",
              "worker_thread": "t-worker-3",
              "updated_at": "2026-12-15T22:00:00Z",
              "version": 2
            }
          ],
          "messages": [
            {
              "id": "m-1",
              "t": "2026-12-16T05:00:00Z",
              "direction": "out",
              "text": "Morning brief is ready.",
              "thread": null,
              "read": true
            },
            {
              "id": "m-2",
              "t": "2026-12-16T05:15:00Z",
              "direction": "in",
              "text": "Thanks, hold the refund email for now.",
              "thread": null,
              "read": true
            },
            {
              "id": "m-3",
              "t": "2026-12-16T06:01:00Z",
              "direction": "out",
              "text": "Need your call on the backup window.",
              "thread": "t-1",
              "read": false
            }
          ],
          "unread": 1
        }
    """.trimIndent()

    @Test
    fun parsesWorkQueueAndMessagesPreservingOrderAndNullables() {
        val a = LorAssistant.parse(sampleJson)
        assertEquals(4, a.work.size)
        assertEquals(listOf("w-needs", "w-prop", "w-run", "w-done"), a.work.map { it.id })
        assertEquals(WorkState.NEEDS_YOU, a.work[0].state)
        assertEquals(WorkPriority.HIGH, a.work[0].priority)
        assertEquals("t-1", a.work[0].sourceThread)
        assertEquals("/tasks/t-1", a.work[0].sourceLink)
        assertEquals("life-on-rails", a.work[0].project)
        assertNull(a.work[0].result)
        assertNull(a.work[0].workerThread)
        assertEquals(3, a.work[0].version)
        assertEquals("Posted summary to inbox.", a.work[3].result)
        assertEquals("t-worker-3", a.work[3].workerThread)

        assertEquals(3, a.messages.size)
        assertEquals(listOf("m-1", "m-2", "m-3"), a.messages.map { it.id })
        assertEquals(MessageDirection.OUT, a.messages[0].direction)
        assertEquals(MessageDirection.IN, a.messages[1].direction)
        assertEquals("t-1", a.messages[2].thread)
        assertFalse(a.messages[2].read)
        assertEquals(1, a.unread)
        assertEquals(1, a.needsYouCount)
        assertEquals(1, a.proposedCount)
        assertEquals(3, a.openWork.size)
        assertEquals(1, a.closedWork.size)
        assertEquals("m-3", a.latestMessageId)
        assertEquals("m-3", a.latestUnreadAssistantMessage?.id)
    }

    @Test
    fun rejectsUnknownStatePriorityOrDirection() {
        assertFailsWith<IllegalArgumentException> {
            LorAssistant.parse(sampleJson.replace("\"needs_you\"", "\"mystery\""))
        }
        assertFailsWith<IllegalArgumentException> {
            LorAssistant.parse(sampleJson.replace("\"high\"", "\"urgent\""))
        }
        assertFailsWith<IllegalArgumentException> {
            LorAssistant.parse(sampleJson.replace("\"out\"", "\"sideways\""))
        }
    }

    @Test
    fun stateActionMatrixMatchesContractExactly() {
        // approve: proposed / later only
        assertEquals(
            setOf(WorkState.PROPOSED, WorkState.LATER),
            WorkState.entries.filter { it.canApprove }.toSet(),
        )
        // later: proposed / ready / needs_you
        assertEquals(
            setOf(WorkState.PROPOSED, WorkState.READY, WorkState.NEEDS_YOU),
            WorkState.entries.filter { it.canLater }.toSet(),
        )
        // dismiss: proposed / ready / needs_you / later
        assertEquals(
            setOf(WorkState.PROPOSED, WorkState.READY, WorkState.NEEDS_YOU, WorkState.LATER),
            WorkState.entries.filter { it.canDismiss }.toSet(),
        )
        // priority: open excluding running
        assertEquals(
            setOf(WorkState.PROPOSED, WorkState.READY, WorkState.NEEDS_YOU, WorkState.LATER),
            WorkState.entries.filter { it.canChangePriority }.toSet(),
        )
        // answer: needs_you only
        assertEquals(
            setOf(WorkState.NEEDS_YOU),
            WorkState.entries.filter { it.canAnswer }.toSet(),
        )
        // running, done, dismissed allow no mutating work actions
        for (state in listOf(WorkState.RUNNING, WorkState.DONE, WorkState.DISMISSED)) {
            assertFalse(state.canApprove, state.name)
            assertFalse(state.canLater, state.name)
            assertFalse(state.canDismiss, state.name)
            assertFalse(state.canChangePriority, state.name)
            assertFalse(state.canAnswer, state.name)
        }
    }

    @Test
    fun isAllowedForChecksStateAndAnswerText() {
        val a = LorAssistant.parse(sampleJson)
        val needs = a.work[0]
        val running = a.work[2]
        assertTrue(AssistantAction.Answer(needs.id, needs.version, "2 AM EST").isAllowedFor(needs))
        assertFalse(AssistantAction.Answer(needs.id, needs.version, "   ").isAllowedFor(needs))
        assertFalse(AssistantAction.Approve(needs.id, needs.version).isAllowedFor(needs))
        assertFalse(AssistantAction.Priority(running.id, running.version, WorkPriority.LOW).isAllowedFor(running))
        assertFalse(AssistantAction.Later("other-id", needs.version).isAllowedFor(needs))
    }

    @Test
    fun serializesAllPostActionsToExactContractJson() {
        fun parse(action: AssistantAction) = Json.parseToJsonElement(action.toJson()).jsonObject

        parse(AssistantAction.Approve("w-1", 2)).let {
            assertEquals("approve", it["action"]?.jsonPrimitive?.content)
            assertEquals("w-1", it["id"]?.jsonPrimitive?.content)
            assertEquals(2, it["version"]?.jsonPrimitive?.int)
            assertEquals(setOf("action", "id", "version"), it.keys)
        }
        parse(AssistantAction.Later("w-2", 5)).let {
            assertEquals("later", it["action"]?.jsonPrimitive?.content)
            assertEquals("w-2", it["id"]?.jsonPrimitive?.content)
            assertEquals(5, it["version"]?.jsonPrimitive?.int)
        }
        parse(AssistantAction.Dismiss("w-3", 1)).let {
            assertEquals("dismiss", it["action"]?.jsonPrimitive?.content)
            assertEquals("w-3", it["id"]?.jsonPrimitive?.content)
            assertEquals(1, it["version"]?.jsonPrimitive?.int)
        }
        parse(AssistantAction.Priority("w-4", 7, WorkPriority.HIGH)).let {
            assertEquals("priority", it["action"]?.jsonPrimitive?.content)
            assertEquals("w-4", it["id"]?.jsonPrimitive?.content)
            assertEquals(7, it["version"]?.jsonPrimitive?.int)
            assertEquals("high", it["priority"]?.jsonPrimitive?.content)
        }
        parse(AssistantAction.Answer("w-5", 3, "Use 03:00 UTC")).let {
            assertEquals("answer", it["action"]?.jsonPrimitive?.content)
            assertEquals("w-5", it["id"]?.jsonPrimitive?.content)
            assertEquals(3, it["version"]?.jsonPrimitive?.int)
            assertEquals("Use 03:00 UTC", it["text"]?.jsonPrimitive?.content)
        }
        parse(AssistantAction.Send("Hello assistant")).let {
            assertEquals("send", it["action"]?.jsonPrimitive?.content)
            assertEquals("Hello assistant", it["text"]?.jsonPrimitive?.content)
            assertFalse("reply_to" in it)
        }
        parse(AssistantAction.Send("Yes go ahead", replyTo = "m-3")).let {
            assertEquals("send", it["action"]?.jsonPrimitive?.content)
            assertEquals("Yes go ahead", it["text"]?.jsonPrimitive?.content)
            assertEquals("m-3", it["reply_to"]?.jsonPrimitive?.content)
        }
        parse(AssistantAction.Read("m-9")).let {
            assertEquals("read", it["action"]?.jsonPrimitive?.content)
            assertEquals("m-9", it["id"]?.jsonPrimitive?.content)
            assertEquals(setOf("action", "id"), it.keys)
        }
    }

    @Test
    fun notificationPlannerDeduplicatesAndClearsOnRead() {
        val a = LorAssistant.parse(sampleJson)
        // First unread assistant message triggers a notification.
        // An unread update suppressed on screen is eligible as soon as the activity pauses.
        assertEquals(AssistantAlerts.AlertPlan.Keep, AssistantAlerts.plan(a, null, visible = true))
        val first = assertIs<AssistantAlerts.AlertPlan.Notify>(AssistantAlerts.plan(a, null, visible = false))
        assertEquals("m-3", first.latestId)
        assertEquals(1, first.unreadCount)
        assertEquals("Assistant", first.title)
        assertEquals("Need your call on the backup window.", first.latestText)

        // Same latest id -> Keep (no duplicate buzz).
        assertEquals(AssistantAlerts.AlertPlan.Keep, AssistantAlerts.plan(a, "m-3"))

        // Second unread assistant message arrives -> Notify with updated count and previews.
        val more = a.copy(
            messages = a.messages + LorAssistant.Message(
                id = "m-4",
                t = Instant.parse("2026-12-16T06:05:00Z"),
                direction = MessageDirection.OUT,
                text = "Also triaged 2 new threads.",
                read = false,
            ),
            unread = 2,
        )
        val second = assertIs<AssistantAlerts.AlertPlan.Notify>(AssistantAlerts.plan(more, "m-3"))
        assertEquals("m-4", second.latestId)
        assertEquals(2, second.unreadCount)
        assertEquals("Assistant (2 unread)", second.title)
        assertEquals(listOf("Need your call on the backup window.", "Also triaged 2 new threads."), second.previewLines)

        // Once read (unread = 0) -> Clear notification.
        val read = more.copy(messages = more.messages.map { it.copy(read = true) }, unread = 0)
        assertEquals(AssistantAlerts.AlertPlan.Clear, AssistantAlerts.plan(read, "m-4"))
    }

    @Test
    fun assistantGateReflectsLoadingBlockedOpenAndStale() {
        val t = Instant.parse("2026-12-16T06:00:00Z")
        val data = LorAssistant.parse(sampleJson)
        assertEquals(PageGate.Loading, Gates.assistant(LorUi()))
        assertEquals(PageGate.Blocked(ServiceState.Offline), Gates.assistant(LorUi(assistant = Kept(null, ServiceState.Offline))))
        assertEquals(PageGate.Open, Gates.assistant(LorUi(assistant = Kept(data, ServiceState.Ready, current = true, at = t))))
        assertEquals(PageGate.Stale(t), Gates.assistant(LorUi(assistant = Kept(data, ServiceState.Offline, current = false, at = t))))
    }

    @Test
    fun summaryLineReflectsCounts() {
        val a = LorAssistant.parse(sampleJson)
        assertEquals("1 unread · 1 needs you · 1 proposed · 1 running", assistantSummaryLine(a))
        assertEquals("All clear · Queue & Inbox", assistantSummaryLine(LorAssistant()))
    }

    @Test
    fun parsesT3ThreadLinks() {
        assertEquals("env-1" to "t-abc", parseT3ThreadLink("t3-thread://v2/env-1/t-abc"))
        assertEquals(null to "t-abc", parseT3ThreadLink("t3-thread://v1/t-abc"))
        assertEquals(null to "t-abc", parseT3ThreadLink("t3-thread://v2/t-abc"))
        assertNull(parseT3ThreadLink("https://example.com/thread/1"))
        assertNull(parseT3ThreadLink("/tasks/1"))
        assertNull(parseT3ThreadLink(null))
    }
}
