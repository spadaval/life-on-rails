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
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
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
        var failReads = false
        var endpoint = "https://lor.example/device/assistant"
        val requests = mutableListOf<SubmissionRequest>()
        val endpoints = mutableListOf<String>()
        val actions = mutableListOf<AssistantAction>()
        var respond: suspend (SubmissionRequest) -> SubmissionResult? = { SubmissionResult.Accepted(it.submission.id, observation) }
        val reads = LorReads(
            scope.backgroundScope,
            fetchHome = { DeviceHome.parse(json("home-queue.json")) },
            fetchTasks = { DeviceTasks.parse(json("tasks.json")) },
            fetchPeople = { DevicePeople.parse(json("people.json")) },
            describe = { "Offline" }, clock = { scope.testScheduler.currentTime }, log = {},
            fetchAssistant = { if (failReads) error("offline"); inbox },
        )
        val writes = AssistantWrites(
            scope.backgroundScope, reads, send = { actions += it }, describe = { "Offline" }, log = {},
            submission = { request, address -> requests += request; endpoints += address; respond(request) },
            deviceEndpoint = { endpoint },
        )
        init { reads.refreshAssistant() }
    }

    @Test fun lostReplyChecksSameFrozenSubmissionAndIntentionalRepetitionSendsTwice() = runTest {
        val f = Fixture(this)
        runCurrent()
        var deliveries = 0
        var loseReply = true
        val received = mutableSetOf<String>()
        f.respond = { request ->
            if (request.action == SubmissionAction.SUBMIT) {
                assertTrue(received.add(request.submission.id))
                deliveries++
            }
            if (loseReply) { loseReply = false; error("response lost after receiver accepted") }
            if (request.submission.id in received) SubmissionResult.Accepted(request.submission.id, observation) else null
        }
        f.writes.selectReplyTo(quote)
        f.writes.editDraft("  Paper moon  ")
        f.writes.sendMessage()
        f.writes.sendMessage() // A double tap while busy has no second request.
        runCurrent()
        val frozen = f.requests.single().submission
        assertEquals("Paper moon", frozen.text)
        assertEquals(quote, frozen.replyTo)
        assertEquals("  Paper moon  ", f.writes.draft)
        assertEquals("Check", f.writes.ui().sendLabel)
        assertEquals(1, deliveries)

        // The reply evicts its own quote from the latest 50; a failed next refresh keeps it usable.
        f.inbox = LorAssistant(messages = listOf(message(otherQuote)))
        f.reads.refreshAssistant()
        runCurrent()
        f.failReads = true
        f.writes.refresh()
        runCurrent()
        repeat(2) { f.writes.ui() } // Reopening/recomposition and reads do not dispatch.
        assertEquals(1, f.requests.size)
        assertNull(f.writes.ui().composerProblem(f.reads.assistant.value))
        f.writes.sendMessage()
        runCurrent()
        assertEquals(SubmissionAction.CHECK, f.requests.last().action)
        assertEquals(frozen, f.requests.last().submission)
        assertEquals(1, deliveries)
        assertEquals("", f.writes.draft)
        assertNull(f.writes.replyToId)
        assertTrue(f.writes.ui().sendNotice!!.contains("accepted"))

        // A separate explicit identical message receives a fresh ID, not a prose-history match.
        f.writes.editDraft("Paper moon")
        f.writes.sendMessage()
        runCurrent()
        assertEquals(2, deliveries)
        assertNotEquals(frozen.id, f.requests.last().submission.id)
        assertEquals(SubmissionAction.SUBMIT, f.requests.last().action)
    }

    @Test fun changingAnUnconfirmedQuoteWarnsBeforeAnotherSend() = runTest {
        for (target in listOf(null, otherQuote)) {
            val f = Fixture(this)
            runCurrent()
            f.writes.editDraft("Paper moon")
            f.writes.selectReplyTo(quote)
            f.respond = { null }
            f.writes.sendMessage()
            runCurrent()
            val earlier = f.requests.single().submission
            f.writes.selectReplyTo(target)
            assertEquals(1, f.requests.size)
            assertEquals("Send", f.writes.ui().sendLabel)
            assertTrue(f.writes.ui().sendNotice.orEmpty().contains("duplicate"))
            f.writes.editDraft("Paper moon again")
            assertTrue(f.writes.ui().sendNotice.orEmpty().contains("duplicate"))
            f.writes.sendMessage()
            runCurrent()
            assertNotEquals(earlier.id, f.requests.last().submission.id)
            assertEquals(target, f.requests.last().submission.replyTo)
        }
    }

    @Test fun explicitStartOverKeepsWordsAndQuoteAndRequiresAnotherSend() = runTest {
        val f = Fixture(this)
        runCurrent()
        f.respond = { null }
        f.writes.editDraft("Paper moon")
        f.writes.selectReplyTo(quote)
        f.writes.sendMessage()
        runCurrent()
        val original = f.requests.single().submission
        f.writes.sendMessage()
        runCurrent()
        assertEquals(SubmissionAction.CHECK, f.requests.last().action)
        assertEquals(original, f.requests.last().submission)
        f.writes.startOver()
        assertEquals(2, f.requests.size)
        assertEquals("Paper moon", f.writes.draft)
        assertEquals(quote, f.writes.replyToId)
        assertEquals("Send", f.writes.ui().sendLabel)
        assertTrue(f.writes.ui().sendNotice!!.contains("earlier message"))
        f.writes.sendMessage()
        runCurrent()
        assertNotEquals(original.id, f.requests.last().submission.id)
        assertEquals(SubmissionAction.SUBMIT, f.requests.last().action)
    }

    @Test fun aMissingQuoteCanOnlyRefuseAQuotedSubmission() = runTest {
        for (target in listOf(null, quote)) {
            val f = Fixture(this)
            runCurrent()
            f.writes.editDraft("Paper moon")
            f.writes.selectReplyTo(target)
            f.respond = { SubmissionResult.Refused(it.submission.id, "quote-missing") }
            f.writes.sendMessage()
            runCurrent()
            val original = f.requests.single().submission
            assertEquals(if (target == null) "Check" else "Send", f.writes.ui().sendLabel)
            f.writes.sendMessage()
            runCurrent()
            if (target == null) {
                assertEquals(SubmissionAction.CHECK, f.requests.last().action)
                assertEquals(original, f.requests.last().submission)
            } else {
                assertEquals(SubmissionAction.SUBMIT, f.requests.last().action)
                assertNotEquals(original.id, f.requests.last().submission.id)
            }
        }
    }

    @Test fun onlyMatchingOriginalSubmitRefusalPermitsAnotherFirstAttempt() = runTest {
        val f = Fixture(this)
        runCurrent()
        f.writes.editDraft("Paper moon")
        f.respond = { SubmissionResult.Refused(it.submission.id, "assistant-unavailable") }
        f.writes.sendMessage()
        runCurrent()
        assertNull(f.writes.ui().submissionId)
        assertEquals("Paper moon", f.writes.draft)
        assertTrue(f.writes.ui().sendNotice!!.contains("not sent"))
        f.respond = { SubmissionResult.Conflict(it.submission.id) }
        f.writes.sendMessage()
        runCurrent()
        val original = f.requests.last().submission
        assertEquals("Check", f.writes.ui().sendLabel)
        // Defense in the controller as well as parser: even a typed check refusal is not permission.
        f.respond = { SubmissionResult.Refused(it.submission.id, "quote-missing") }
        f.writes.sendMessage()
        runCurrent()
        assertEquals(original, f.requests.last().submission)
        assertEquals("Check", f.writes.ui().sendLabel)
        f.respond = { SubmissionResult.Refused(quote, "assistant-unavailable") }
        f.writes.sendMessage()
        runCurrent()
        assertEquals("Check", f.writes.ui().sendLabel)
        assertEquals("Paper moon", f.writes.draft)
    }

    @Test fun lateResultsCannotClearEditsEvenWhenWordsAndQuotesReturnToTheirOriginalValues() = runTest {
        for (edit in listOf("text", "quote", "new quote")) for (late in listOf("accepted", "refused", "uncertain", "failure")) {
            val f = Fixture(this)
            runCurrent()
            val gate = CompletableDeferred<Unit>()
            f.respond = { request ->
                gate.await()
                when (late) {
                    "accepted" -> SubmissionResult.Accepted(request.submission.id, observation)
                    "refused" -> SubmissionResult.Refused(request.submission.id, "quote-missing")
                    "uncertain" -> SubmissionResult.Uncertain(request.submission.id)
                    else -> error("offline")
                }
            }
            f.writes.editDraft("Paper moon")
            f.writes.selectReplyTo(quote)
            f.writes.sendMessage()
            runCurrent()
            if (edit == "text") {
                f.writes.editDraft("")
                f.writes.editDraft("Paper moon")
            } else {
                f.writes.selectReplyTo(otherQuote)
                if (edit == "quote") f.writes.selectReplyTo(quote)
            }
            val warning = f.writes.ui().sendNotice
            assertTrue(warning.orEmpty().contains("duplicate"))
            gate.complete(Unit)
            runCurrent()
            assertEquals(late, "Paper moon", f.writes.draft)
            assertEquals(if (edit == "new quote") otherQuote else quote, f.writes.replyToId)
            assertNull(f.writes.ui().submissionId)
            assertEquals(warning, f.writes.ui().sendNotice)
            f.respond = { SubmissionResult.Accepted(it.submission.id, observation) }
            f.writes.sendMessage()
            runCurrent()
            assertNotEquals(f.requests.first().submission.id, f.requests.last().submission.id)
        }
    }

    @Test fun lateCheckCannotClearNewReplyOrItsQuote() = runTest {
        val f = Fixture(this)
        runCurrent()
        f.writes.editDraft("Paper moon")
        f.writes.selectReplyTo(quote)
        f.respond = { null }
        f.writes.sendMessage()
        runCurrent()
        val gate = CompletableDeferred<SubmissionResult?>()
        f.respond = { gate.await() }
        f.writes.sendMessage()
        runCurrent()
        f.writes.editDraft("New words")
        f.writes.selectReplyTo(otherQuote)
        val warning = f.writes.ui().sendNotice
        assertTrue(warning.orEmpty().contains("duplicate"))
        gate.complete(SubmissionResult.Accepted(f.requests.first().submission.id, observation))
        runCurrent()
        assertEquals("New words", f.writes.draft)
        assertEquals(otherQuote, f.writes.replyToId)
        assertEquals(warning, f.writes.ui().sendNotice)
        assertEquals("Send", f.writes.ui().sendLabel)
    }

    @Test fun missingQuoteBlocksFreshSendAfterStartOverButNeverBlocksCheck() = runTest {
        val f = Fixture(this)
        runCurrent()
        f.writes.editDraft("Paper moon")
        f.writes.selectReplyTo(quote)
        f.respond = { null }
        f.writes.sendMessage()
        runCurrent()
        f.inbox = LorAssistant()
        f.reads.refreshAssistant()
        runCurrent()
        f.writes.sendMessage()
        runCurrent()
        assertEquals(SubmissionAction.CHECK, f.requests.last().action)
        f.writes.startOver()
        f.writes.sendMessage()
        runCurrent()
        assertEquals(2, f.requests.size)
        assertEquals(quote, f.writes.replyToId)
        assertTrue(f.writes.failures[AssistantUi.SEND_KEY]!!.contains("quoted message"))
        f.writes.selectReplyTo(null)
        f.writes.sendMessage()
        runCurrent()
        assertEquals(SubmissionAction.SUBMIT, f.requests.last().action)
        assertNull(f.requests.last().submission.replyTo)
    }

    @Test fun pendingSubmissionDoesNotFollowChangedServerSettings() = runTest {
        val f = Fixture(this)
        runCurrent()
        f.respond = { null }
        f.writes.editDraft("Paper moon")
        f.writes.sendMessage()
        runCurrent()
        val frozen = f.requests.single().submission
        f.endpoint = "https://other.example/device/assistant"
        f.writes.sendMessage()
        runCurrent()
        assertEquals(1, f.requests.size)
        assertEquals(frozen.id, f.writes.ui().submissionId)
        assertTrue(f.writes.failures[AssistantUi.SEND_KEY]!!.contains("original LoR address"))
        f.endpoint = f.endpoints.first()
        f.writes.sendMessage()
        runCurrent()
        assertEquals(frozen, f.requests.last().submission)
        assertEquals(SubmissionAction.CHECK, f.requests.last().action)
        assertEquals(listOf(f.endpoint, f.endpoint), f.endpoints)
    }

    @Test fun unresolvedInboxDoesNotBlockIndependentReadOrWorkActions() = runTest {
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
        assertEquals("Check", f.writes.ui().sendLabel)
        assertEquals(1, f.requests.size)
    }

    @Test fun invalidTextNeverReachesTransportAndMalformedSuccessNeverClearsDraft() = runTest {
        val f = Fixture(this)
        runCurrent()
        for (text in listOf(" ", "x".repeat(16001), "🌙".repeat(8001), "x\u0000y", "x\ud800", "x\udfff")) {
            f.writes.editDraft(text)
            f.writes.sendMessage()
            runCurrent()
            assertEquals(0, f.requests.size)
        }
        f.writes.editDraft("Paper moon")
        f.respond = { SubmissionResult.Accepted(it.submission.id, "1-0-4000-8000-1") }
        f.writes.sendMessage()
        runCurrent()
        assertEquals("Paper moon", f.writes.draft)
        assertEquals("Check", f.writes.ui().sendLabel)
    }

    @Test fun incompatibleOldServerCannotDispatchAndTransportErrorsStayCheckOnly() = runTest {
        val f = Fixture(this)
        runCurrent()
        var legacyDeliveries = 0
        val settings = ServerSettings("https://lor.example")
        f.respond = { request ->
            LorClient(settings) { url -> object : HttpURLConnection(url) {
                private val body = ByteArrayOutputStream()
                override fun connect() {}
                override fun disconnect() {}
                override fun usingProxy() = false
                override fun getOutputStream() = body
                override fun getResponseCode(): Int {
                    // The old app parser has only top-level send/read/work actions.
                    if (JSONObject(body.toString()).optString("action") == "send") legacyDeliveries++
                    return 400
                }
                override fun getErrorStream() = """{"error":{"message":"unknown action"}}""".byteInputStream()
            } }.assistantSubmission(request, f.endpoint)
        }
        f.writes.editDraft("Paper moon")
        f.writes.sendMessage()
        runCurrent()
        assertEquals("Check", f.writes.ui().sendLabel)
        f.writes.sendMessage()
        runCurrent()
        assertEquals(listOf(SubmissionAction.SUBMIT, SubmissionAction.CHECK), f.requests.map { it.action })
        assertEquals(f.requests.first().submission, f.requests.last().submission)
        assertEquals("Paper moon", f.writes.draft)
        assertEquals(0, legacyDeliveries)
    }
}
