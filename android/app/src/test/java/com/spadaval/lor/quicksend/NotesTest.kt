package com.spadaval.lor.quicksend

import com.spadaval.lor.net.ServerSettings
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.*
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.IOException

@OptIn(ExperimentalCoroutinesApi::class)
class NotesTest {
    private val inbox = "00000000-0000-4000-8000-000000000108"
    private val instance = "00000000-0000-4000-8000-000000000400"
    private val operation = "00000000-0000-4000-8000-000000000300"
    private class Disk : NoteStorage {
        var saved = NoteRecord()
        var writes = 0
        var failAt = -1
        var dieAt = -1
        override fun read() = NoteRecord.decode(saved.encode())
        override fun write(record: NoteRecord) {
            writes++
            if (writes == failAt) throw IOException("fictional storage failure")
            saved = NoteRecord.decode(record.encode())
            if (writes == dieAt) throw kotlinx.coroutines.CancellationException("process interruption")
        }
    }
    private inner class Server : NoteTransport {
        var currentInbox: String? = inbox
        var currentInstance = instance
        var receipt: NoteReceipt? = null
        var loseReply = false
        var invalidReceipt = false
        var beforeSave: (() -> Unit)? = null
        var checks = 0
        val sends = mutableListOf<String>()
        var appends = 0
        override fun check(operation: String): NoteCheck { checks++; return NoteCheck(currentInbox, currentInstance, receipt) }
        override fun save(pending: PendingNote): NoteReceipt {
            beforeSave?.invoke()
            sends += pending.request().toString()
            if (receipt == null) {
                appends++
                receipt = NoteReceipt(pending.operation, pending.inbox!!, NoteProtocol.digest(pending.inbox, pending.text, pending.device), 8, "2026-12-20T12:00:00.000Z")
            }
            if (loseReply) throw IOException("fictional lost reply: must not reach UI")
            return if (invalidReceipt) receipt!!.copy(digest = "0".repeat(64)) else receipt!!
        }
    }
    @Test fun lostReplyAndChangeUndoRecoverOriginalWithoutClosingOrClearingNewerDraft() = runTest {
        val disk = Disk(); val server = Server().apply { loseReply = true }
        val dispatcher = StandardTestDispatcher(testScheduler)
        var ids = 0
        fun open() = Notes(disk, { ServerSettings("https://fictional.example") }, { "fictional-phone" }, this, { server }, dispatcher) { ids++; operation }
        val notes = open()
        assertEquals(0, server.checks)
        notes.edit("  Original\r\n雪 🛤️  "); notes.save(); runCurrent()
        assertEquals("Original\r\n雪 🛤️", notes.ui.value.submitted)
        notes.edit("later"); notes.edit("  Original\r\n雪 🛤️  ")
        val folded = open()
        assertEquals(notes.ui.value.draft, folded.ui.value.draft)
        assertEquals(1, server.checks) // opening/folding performs no check
        server.loseReply = false
        server.currentInstance = "00000000-0000-4000-8000-000000000401"
        folded.retry(); runCurrent()
        assertNull(folded.ui.value.submitted)
        assertEquals("  Original\r\n雪 🛤️  ", folded.ui.value.draft)
        assertEquals(1, server.appends)
        assertEquals(1, ids)
        assertEquals(1, server.sends.size)
        // An intentional identical Note after confirmation is a different operation.
        val next = "00000000-0000-4000-8000-000000000301"
        server.receipt = null
        val later = Notes(disk, { ServerSettings("https://fictional.example") }, { "fictional-phone" }, this, { server }, dispatcher) { next }
        later.save(); runCurrent()
        assertEquals(next, disk.saved.accepted!!.operation)
        assertEquals(2, server.appends)
    }
    @Test fun retriesUseIdenticalRequestAfterLostReplyWithNoReceiptAtSameInstance() = runTest {
        val disk = Disk(); val server = Server().apply { loseReply = true }
        val n = Notes(disk, { ServerSettings("https://fictional.example/") }, { "fictional-phone" }, this, { server }, StandardTestDispatcher(testScheduler)) { operation }
        n.edit("Original"); n.save(); runCurrent()
        server.receipt = null // emulate loss before acceptance instead
        n.edit("later"); n.edit("Original")
        n.save(); runCurrent() // still-open Save is recovery for original ID
        assertEquals(2, server.sends.size)
        assertEquals(server.sends[0], server.sends[1])
        assertEquals(operation, disk.saved.pending!!.operation)
        assertEquals("Original", disk.saved.draft)
    }
    @Test fun everyDurableBoundaryStopsBeforeNextNetworkStepAndSurvivesProcessDeath() = runTest {
        // write 1 = draft; 2 = freeze; 3 = checked/send-possible; 4 = receipt; 5 = clear
        for (boundary in 2..5) for (crash in listOf(false, true)) {
            val disk = Disk().apply { if (crash) dieAt = boundary else failAt = boundary }
            val server = Server()
            fun open() = Notes(disk, { ServerSettings("https://fictional.example") }, { "fictional-phone" }, this, { server }, StandardTestDispatcher(testScheduler)) { operation }
            val n = open(); n.edit("Original"); n.save(); runCurrent()
            if (boundary <= 3) assertEquals(0, server.sends.size) else assertEquals(1, server.sends.size)
            if (boundary == 2) assertEquals(0, server.checks)
            val checks = server.checks; val sends = server.sends.size
            disk.dieAt = -1; disk.failAt = -1
            val reopened = open()
            assertEquals(checks, server.checks); assertEquals(sends, server.sends.size)
            if (disk.saved.pending == null) reopened.save() else reopened.retry()
            runCurrent()
            assertEquals(1, server.appends)
            assertNull(reopened.ui.value.submitted)
        }
    }
    @Test fun restartWithoutEvidenceRequiresReviewedDecisionAndReplacementInboxBlocksSave() = runTest {
        val disk = Disk(); val server = Server().apply { loseReply = true }
        val n = Notes(disk, { ServerSettings("https://fictional.example") }, { "fictional-phone" }, this, { server }, StandardTestDispatcher(testScheduler)) { operation }
        n.edit("Original"); n.save(); runCurrent()
        server.receipt = null
        server.currentInstance = "00000000-0000-4000-8000-000000000401"
        n.retry(); runCurrent()
        val firstReview = requireNotNull(n.ui.value.review)
        assertEquals(1, server.sends.size)
        server.currentInstance = "00000000-0000-4000-8000-000000000402"
        n.check(); runCurrent()
        val currentReview = requireNotNull(n.ui.value.review)
        assertNotSame(firstReview, currentReview)
        val checks = server.checks
        n.reviewedRetry(firstReview); runCurrent()
        assertEquals(checks, server.checks)
        assertEquals(1, server.sends.size)
        server.loseReply = false
        n.reviewedRetry(currentReview); runCurrent()
        assertEquals(2, server.sends.size)
        val replay = JSONObject(server.sends.last())
        assertEquals(server.currentInstance, replay.getString("instance_id"))
        assertEquals(operation, replay.getString("operation_id"))
        assertEquals(inbox, replay.getString("inbox_id"))
        assertEquals("Original", replay.getString("text"))
        assertEquals("fictional-phone", replay.getString("device"))
        assertEquals(server.receipt, disk.saved.accepted)
        assertNull(n.ui.value.submitted)
        server.receipt = null; server.loseReply = true
        n.edit("second"); n.save(); runCurrent()
        server.receipt = null
        server.currentInbox = "00000000-0000-4000-8000-000000000109"
        val sends = server.sends.size
        n.retry(); runCurrent()
        assertEquals(sends, server.sends.size); assertEquals("second", n.ui.value.submitted)
        server.currentInbox = null; n.retry(); runCurrent(); assertEquals(sends, server.sends.size)
    }
    @Test fun changedSettingsOrLabelCannotContactEndpointButMatchingReceiptOutranksReplacedInbox() = runTest {
        val disk = Disk(); val server = Server().apply { loseReply = true }
        var url = "https://fictional.example"; var label = "fictional-phone"
        val n = Notes(disk, { ServerSettings(url) }, { label }, this, { server }, StandardTestDispatcher(testScheduler)) { operation }
        n.edit("Original"); n.save(); runCurrent()
        url = "https://other.example"; n.retry(); runCurrent()
        assertEquals(1, server.checks)
        url = "https://fictional.example"; label = "other"; n.check(); runCurrent(); assertEquals(1, server.checks)
        label = "fictional-phone"; server.currentInbox = null
        n.check(); runCurrent(); assertNull(n.ui.value.submitted)
    }
    @Test fun alteredReceiptNeverClearsAndLateReplyKeepsLatestDraft() = runTest {
        val disk = Disk(); val server = Server().apply { invalidReceipt = true }
        lateinit var n: Notes
        server.beforeSave = { n.edit("Later unsent") }
        n = Notes(disk, { ServerSettings("https://fictional.example") }, { "fictional-phone" }, this, { server }, StandardTestDispatcher(testScheduler)) { operation }
        n.edit("Original"); n.save(); runCurrent()
        assertEquals("Original", n.ui.value.submitted); assertEquals("Later unsent", disk.saved.draft)
        server.invalidReceipt = false; n.check(); runCurrent()
        assertNull(n.ui.value.submitted); assertEquals("Later unsent", disk.saved.draft)
        assertFalse(n.ui.value.message!!.contains("fictional lost reply"))
    }
    @Test fun validationAndUnreadableStorageBlockFreezeAndNetwork() = runTest {
        val server = Server(); val dispatcher = StandardTestDispatcher(testScheduler)
        for (raw in listOf(" ", "\u0000", "\ud800", "x".repeat(8001))) {
            val d = Disk(); val n = Notes(d, { ServerSettings("https://fictional.example") }, { "fictional-phone" }, this, { server }, dispatcher)
            n.edit(raw); n.save(); runCurrent(); assertNull(d.saved.pending)
        }
        for (label in listOf("UPPER", "", "x".repeat(65))) {
            val d = Disk(); val n = Notes(d, { ServerSettings("https://fictional.example") }, { label }, this, { server }, dispatcher)
            n.edit("Original"); n.save(); runCurrent(); assertNull(d.saved.pending)
        }
        val broken = object : NoteStorage {
            override fun read(): NoteRecord = error("private filename")
            override fun write(record: NoteRecord) = error("must never overwrite")
        }
        val n = Notes(broken, { ServerSettings("") }, { "fictional-phone" }, this, { server }, dispatcher)
        n.edit("text"); n.save(); n.retire(); runCurrent()
        assertTrue(n.ui.value.storageBlocked); assertFalse(n.ui.value.message!!.contains("private filename"))
        assertEquals(0, server.checks)
    }
    @Test fun failedDraftCheckpointMustFlushBeforeSendingAndRetirementKeepsDraft() = runTest {
        val disk = Disk().apply { failAt = 1 }; val server = Server()
        val n = Notes(disk, { ServerSettings("https://fictional.example") }, { "fictional-phone" }, this, { server }, StandardTestDispatcher(testScheduler)) { operation }
        n.edit("Original"); assertEquals("Original", n.ui.value.draft)
        assertTrue(n.ui.value.storageBlocked)
        n.save(); runCurrent(); assertEquals(1, server.appends)
        server.receipt = null; server.loseReply = true
        n.edit("Next"); n.save(); runCurrent(); n.edit("New draft"); n.retire()
        assertNull(n.ui.value.submitted); assertEquals("New draft", disk.saved.draft)
        assertTrue(n.ui.value.message!!.contains("server save"))
    }
}
