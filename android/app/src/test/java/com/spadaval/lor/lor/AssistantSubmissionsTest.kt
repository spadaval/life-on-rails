package com.spadaval.lor.lor

import com.spadaval.lor.net.*
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import kotlin.time.Instant

@OptIn(ExperimentalCoroutinesApi::class)
class AssistantSubmissionsTest {
    private val quote = "20000000-0000-4000-8000-000000000001"
    private val otherQuote = "20000000-0000-4000-8000-000000000002"
    private val observation = "9110ddf0-6360-829a-a755-158c2efd085f"
    private fun message(id: String) = LorAssistant.Message(id, Instant.parse("2026-12-22T12:00:00Z"), MessageDirection.OUT, "Fictional quote")
    private fun json(name: String) = JSONObject(javaClass.classLoader!!.getResource("lor/$name")!!.readText())

    private inner class Fixture(scope: TestScope) {
        var inbox = LorAssistant(messages = listOf(message(quote), message(otherQuote)))
        val sent = mutableListOf<AssistantSubmission>()
        val actions = mutableListOf<AssistantAction>()
        var respond: suspend (AssistantSubmission) -> SubmissionResult? = { accepted(it) }
        val reads = LorReads(
            scope.backgroundScope,
            fetchHome = { DeviceHome.parse(json("home-queue.json")) },
            fetchTasks = { DeviceTasks.parse(json("tasks.json")) },
            fetchPeople = { DevicePeople.parse(json("people.json")) },
            describe = { "Offline" }, clock = { scope.testScheduler.currentTime }, log = {},
            fetchAssistant = { inbox },
        )
        val writes = AssistantWrites(
            scope.backgroundScope, reads, send = { actions += it }, describe = { "Offline" }, log = {},
            submission = { sent += it.submission; respond(it.submission) },
        )
        val notice get() = writes.ui().sendNotice.orEmpty()
        init { reads.refreshAssistant() }
    }
    private fun accepted(s: AssistantSubmission) = SubmissionResult.Accepted(s.id, observation)

    @Test fun afterALostReplySendRepeatsTheSameMessageAndTheSameWordsLaterAreANewOne() = runTest {
        for (lost in listOf<suspend (AssistantSubmission) -> SubmissionResult?>({ error("offline") }, { null }, { SubmissionResult.Uncertain(it.id) })) {
            val f = Fixture(this)
            runCurrent()
            f.respond = lost
            f.writes.selectReplyTo(quote)
            f.writes.editDraft("  Paper moon  ")
            f.writes.sendMessage()
            f.writes.sendMessage() // A double tap while busy sends nothing.
            runCurrent()
            assertEquals("Paper moon", f.sent.single().text)
            assertEquals("  Paper moon  ", f.writes.draft)
            assertEquals("Send", f.writes.ui().sendLabel)
            assertTrue(f.notice.contains("Press Send again"))

            // The quote leaving the inbox does not stop the retry.
            f.inbox = LorAssistant()
            f.reads.refreshAssistant()
            runCurrent()
            assertNull(f.writes.ui().composerProblem(f.reads.assistant.value))
            f.respond = { accepted(it) }
            f.writes.sendMessage()
            runCurrent()
            assertEquals(f.sent[0], f.sent[1])
            assertEquals("", f.writes.draft)
            assertNull(f.writes.replyToId)
            assertTrue(f.notice.startsWith("Sent"))

            f.writes.editDraft("Paper moon")
            f.writes.sendMessage()
            runCurrent()
            assertNotEquals(f.sent[0].id, f.sent[2].id)
        }
    }

    @Test fun changedWordsOrQuoteMakeANewMessage() = runTest {
        for (target in listOf(null, otherQuote)) {
            val f = Fixture(this)
            runCurrent()
            f.respond = { null }
            f.writes.editDraft("Paper moon")
            f.writes.selectReplyTo(quote)
            f.writes.sendMessage()
            runCurrent()
            f.writes.selectReplyTo(target)
            assertNull(f.writes.ui().sendNotice)
            f.writes.sendMessage()
            runCurrent()
            assertNotEquals(f.sent[0].id, f.sent[1].id)
            assertEquals(target, f.sent[1].replyTo)
        }
    }

    @Test fun aRefusalSaysWhyKeepsTheWordsAndStartsAfresh() = runTest {
        for ((result, words) in listOf<Pair<(AssistantSubmission) -> SubmissionResult, String>>(
            { s: AssistantSubmission -> SubmissionResult.Refused(s.id, "assistant-unavailable") } to "unavailable",
            { s: AssistantSubmission -> SubmissionResult.Refused(s.id, "quote-missing") } to "gone",
            { s: AssistantSubmission -> SubmissionResult.Conflict(s.id) } to "Not sent",
        )) {
            val f = Fixture(this)
            runCurrent()
            f.respond = { result(it) }
            f.writes.editDraft("Paper moon")
            f.writes.selectReplyTo(quote)
            f.writes.sendMessage()
            runCurrent()
            assertTrue(f.notice.contains(words))
            assertEquals("Paper moon", f.writes.draft)
            assertEquals(quote, f.writes.replyToId)
            f.writes.sendMessage()
            runCurrent()
            assertNotEquals(f.sent[0].id, f.sent[1].id)
        }
    }

    @Test fun aLateAnswerNeverClearsWordsTypedSince() = runTest {
        for (late in listOf("accepted", "refused", "uncertain", "failure")) {
            val f = Fixture(this)
            runCurrent()
            val gate = CompletableDeferred<Unit>()
            f.respond = {
                gate.await()
                when (late) {
                    "accepted" -> accepted(it)
                    "refused" -> SubmissionResult.Refused(it.id, "quote-missing")
                    "uncertain" -> SubmissionResult.Uncertain(it.id)
                    else -> error("offline")
                }
            }
            f.writes.editDraft("Paper moon")
            f.writes.sendMessage()
            runCurrent()
            f.writes.editDraft("")
            f.writes.editDraft("Paper moon")
            f.writes.selectReplyTo(otherQuote)
            gate.complete(Unit)
            runCurrent()
            assertEquals(late, "Paper moon", f.writes.draft)
            assertEquals(otherQuote, f.writes.replyToId)
            assertNull(f.writes.ui().sendNotice)
            assertNull(f.writes.ui().submissionId)
        }
    }

    @Test fun aSendInFlightDoesNotBlockReadOrWorkActions() = runTest {
        val f = Fixture(this)
        runCurrent()
        val gate = CompletableDeferred<SubmissionResult?>()
        f.respond = { gate.await() }
        f.writes.editDraft("Paper moon")
        f.writes.sendMessage()
        val work = LorAssistant.Work("w-1", "Fictional work", WorkState.PROPOSED, WorkPriority.NORMAL, "Fixture", updatedAt = Instant.parse("2026-12-22T12:00:00Z"), version = 1)
        f.writes.act(work, AssistantAction.Approve(work.id, work.version))
        f.writes.markRead(quote)
        runCurrent()
        assertEquals(listOf(AssistantAction.Approve(work.id, 1), AssistantAction.Read(quote)), f.actions)
        assertTrue(AssistantUi.SEND_KEY in f.writes.busy)
        gate.complete(null)
        runCurrent()
        assertEquals(1, f.sent.size)
    }

    @Test fun invalidTextOrAMissingQuoteIsNeverSent() = runTest {
        val f = Fixture(this)
        runCurrent()
        for (text in listOf(" ", "x".repeat(16001), "🌙".repeat(8001), "x\u0000y", "x\ud800", "x\udfff")) {
            f.writes.editDraft(text)
            f.writes.sendMessage()
        }
        f.writes.editDraft("Paper moon")
        f.writes.selectReplyTo("20000000-0000-4000-8000-000000000009")
        f.writes.sendMessage()
        runCurrent()
        assertEquals(0, f.sent.size)
        assertTrue(f.writes.failures[AssistantUi.SEND_KEY]!!.contains("quoted message"))
    }
}
