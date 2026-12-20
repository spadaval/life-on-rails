package com.spadaval.lor.quicksend

import com.spadaval.lor.net.ServerSettings
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.UUID

/** Process-owned coordinator. All transitions and edits run on Main; only transport runs on IO.
 * A durable boundary precedes every possible send. No lifecycle event calls act(). */
class Notes(
    private val storage: NoteStorage,
    private val settings: () -> ServerSettings,
    private val device: () -> String,
    private val scope: CoroutineScope,
    private val transport: (ServerSettings) -> NoteTransport = { NoteHttp(it) },
    private val io: kotlinx.coroutines.CoroutineDispatcher = Dispatchers.IO,
    private val uuid: () -> String = { UUID.randomUUID().toString() },
) {
    private var record = NoteRecord()
    private var loadFailed = false
    private var dirty = false
    private var busy = false
    private var message: String? = null
    private var review: NoteReview? = null
    private val _ui = MutableStateFlow(NoteUi())
    val ui = _ui.asStateFlow()
    init {
        try { record = storage.read() } catch (_: Exception) {
            loadFailed = true
            message = "The saved Note cannot be read. Keep this phone's storage and recover it before saving another Note."
        }
        publish()
    }
    private fun publish() { _ui.value = NoteUi(record.draft, record.pending?.text, busy, message, review, loadFailed || dirty, record.pending?.operation) }
    private fun commit(next: NoteRecord): Boolean {
        if (loadFailed) return false
        return try { storage.write(next); record = next; dirty = false; true } catch (_: Exception) {
            message = "This phone could not save the Note state. Keep the sheet open and try again. Nothing else will be sent."
            false
        }
    }
    fun edit(text: String) {
        if (loadFailed) return
        // Every edit advances generation, even change-and-undo. Keep a failed draft in memory.
        val next = record.copy(draft = text, generation = record.generation + 1)
        if (!commit(next)) { record = next; dirty = true }
        else message = null
        publish()
    }
    fun retire(operation: String? = record.pending?.operation) {
        if (busy || loadFailed || operation == null || record.pending?.operation != operation) return
        // UI requires a separate confirmation and explains that a server save cannot be undone.
        if (commit(record.copy(pending = null))) { review = null; message = "Phone copy removed. A server save, if any, remains." }
        publish()
    }
    fun save() = act(new = true, send = true)
    fun check() = act(new = false, send = false)
    fun retry() = act(new = false, send = true)
    fun reviewedRetry(confirmed: NoteReview) {
        if (confirmed === review) act(new = false, send = true, reviewed = confirmed.instance)
    }

    private fun finish(receipt: NoteReceipt) {
        val p = record.pending ?: return
        require(p.matches(receipt))
        // Receipt survives a crash before clearing the attempt/editor. Never clear a newer edit.
        if (!commit(record.copy(pending = p.copy(receipt = receipt), accepted = receipt))) return
        val draft = if (record.generation == p.generation) "" else record.draft
        if (commit(record.copy(pending = null, draft = draft))) {
            review = null
            message = "Note saved."
        }
    }
    private fun act(new: Boolean, send: Boolean, reviewed: String? = null) {
        if (busy || loadFailed) return
        busy = true
        review = null
        publish()
        scope.launch {
            try {
                if (dirty && !commit(record)) return@launch
                record.pending?.receipt?.let { finish(it); return@launch }
                val configured = settings()
                val origin = NoteProtocol.origin(configured)
                val label = NoteProtocol.device(device())
                if (record.pending == null) {
                    if (!new) return@launch
                    val frozen = PendingNote(uuid(), NoteProtocol.text(record.draft), label, origin, record.generation)
                    if (!commit(record.copy(pending = frozen))) return@launch
                }
                var p = requireNotNull(record.pending)
                require(p.origin == origin && p.device == label) { "Restore the original LoR address and device name to check this submission." }
                val client = transport(configured)
                val checked = withContext(io) { client.check(p.operation) }
                // Settings may change while a request is in flight. A receipt still describes the
                // frozen request, but do not send any text under a changed current identity.
                checked.receipt?.let { finish(it); return@launch }
                require(NoteProtocol.origin(settings()) == p.origin && NoteProtocol.device(device()) == p.device) {
                    "Restore the original LoR address and device name to retry this submission."
                }
                require(checked.inbox != null && (p.inbox == null || p.inbox == checked.inbox)) {
                    "The inbox is missing or changed. Keep the submitted Note; it cannot be resent here."
                }
                if (p.maySend && p.instance != checked.instance && reviewed != checked.instance) {
                    review = NoteReview(checked.instance)
                    message = "No receipt was found after a server restart. Review the inbox before deciding whether to retry the original Note."
                    return@launch
                }
                if (!send) {
                    message = "No receipt found. Retry submitted Note sends the original words and keeps your newer draft."
                    return@launch
                }
                p = p.copy(inbox = p.inbox ?: checked.inbox, instance = checked.instance, maySend = true)
                // Commit the checked destination and send-possible marker together. A crash here
                // conservatively requires recovery, whether or not the socket was opened.
                if (!commit(record.copy(pending = p))) return@launch
                val receipt = withContext(io) { client.save(p) }
                finish(receipt)
            } catch (e: kotlinx.coroutines.CancellationException) { throw e }
            catch (e: IllegalArgumentException) {
                // Only our local validation messages are eligible for display; transport/parser
                // exceptions can contain private server input and always get fixed wording below.
                message = when (e.message) {
                    "Use 1 to 8,000 characters without NUL.", "The Note contains invalid Unicode.",
                    "Set a device name of 1 to 64 lower-case letters, digits or hyphens.",
                    "Check LoR settings before saving this Note.",
                    "Restore the original LoR address and device name to check this submission.",
                    "Restore the original LoR address and device name to retry this submission.",
                    "The inbox is missing or changed. Keep the submitted Note; it cannot be resent here." -> e.message
                    else -> "The Note result could not be verified. Keep the submitted Note and check again."
                }
            } catch (_: Exception) { message = "The Note result could not be verified. Keep the submitted Note and check again." }
            finally { busy = false; publish() }
        }
    }
}
