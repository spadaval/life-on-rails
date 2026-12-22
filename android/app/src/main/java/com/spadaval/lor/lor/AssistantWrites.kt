package com.spadaval.lor.lor

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.spadaval.lor.net.LorReads
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import java.util.UUID

/**
 * Process-scoped writes and drafts for `/device/assistant` (lor-112k): work queue decisions
 * (`approve`, `later`, `dismiss`, `priority`, `answer`) and versioned inbox submit/check plus read.
 *
 * Calls run in the process's [scope] so leaving the Assistant destination or folding never cancels
 * an in-flight action. Each key (work item id, [AssistantUi.SEND_KEY], or [AssistantUi.READ_KEY])
 * runs at most one request at a time; on success `/device/assistant` refreshes immediately. On
 * failure drafts stay intact. Inbox uncertainty keeps its frozen payload and endpoint in memory;
 * only an explicit Check can read its receipt. No draft or credential is stored on disk here.
 */
class AssistantWrites(
    private val scope: CoroutineScope,
    private val reads: LorReads,
    private val send: suspend (AssistantAction) -> Unit,
    private val describe: (Exception) -> String,
    private val log: (String) -> Unit,
    private val submission: suspend (SubmissionRequest, String) -> SubmissionResult?,
    private val deviceEndpoint: () -> String,
    private val onMarkedRead: (String) -> Unit = {},
) {
    var busy by mutableStateOf(emptySet<String>())
        private set
    var failures by mutableStateOf(emptyMap<String, String>())
        private set
    var draft by mutableStateOf("")
        private set
    var replyToId by mutableStateOf<String?>(null)
        private set
    var answerDrafts by mutableStateOf(emptyMap<String, String>())
        private set
    private data class Pending(val value: AssistantSubmission, val endpoint: String, val revision: Long)
    private var pending by mutableStateOf<Pending?>(null)
    private var revision = 0L
    private var sendNotice by mutableStateOf<String?>(null)
    private var checkingSubmission by mutableStateOf(false)

    fun ui(): AssistantUi = AssistantUi(
        busy = busy,
        failures = failures,
        draft = draft,
        replyToId = replyToId,
        answerDrafts = answerDrafts,
        refreshing = reads.refreshingAssistant,
        submissionId = pending?.value?.id,
        sendNotice = sendNotice,
        checkingSubmission = checkingSubmission,
    )

    fun editAnswer(workId: String, text: String) {
        answerDrafts = if (text.isEmpty()) answerDrafts - workId else answerDrafts + (workId to text)
        failures = failures - workId
    }

    fun editDraft(text: String) {
        if (text == draft) return
        newDraft()
        draft = text
        failures = failures - AssistantUi.SEND_KEY
    }

    fun selectReplyTo(messageId: String?) {
        if (messageId == replyToId) return
        newDraft()
        replyToId = messageId
    }

    private fun newDraft() {
        // Editing or changing a quote can leave an uncertain attempt just like Start over.
        val leavesCheck = pending != null && (checkingSubmission || AssistantUi.SEND_KEY !in busy)
        revision++
        pending = null
        sendNotice = if (leavesCheck || sendNotice == NEW_MESSAGE) NEW_MESSAGE else null
        failures = failures - AssistantUi.SEND_KEY
    }

    /** Called only after the UI warns that a separate submission may duplicate the first. */
    fun startOver() {
        if (AssistantUi.SEND_KEY in busy || pending == null) return
        newDraft()
    }

    fun refresh() {
        reads.refreshAssistant()
    }

    /** Executes a work queue action if valid for [work]'s current state and not already in flight. */
    fun act(work: LorAssistant.Work, action: AssistantAction) {
        val key = work.id
        if (key in busy) return
        if (!action.isAllowedFor(work)) {
            failures = failures + (key to "That action isn't available while this item is ${work.state.label.lowercase()}.")
            return
        }
        val sentAnswer = (action as? AssistantAction.Answer)?.text
        val draftBefore = answerDrafts[key]
        busy = busy + key
        failures = failures - key
        scope.launch {
            try {
                send(action)
                if (sentAnswer != null && answerDrafts[key] == draftBefore) {
                    answerDrafts = answerDrafts - key
                }
                log("assistant ${actionName(action)} $key: ok")
                reads.refreshAssistant()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                failures = failures + (key to describe(e))
                log("assistant ${actionName(action)} $key: ${e.javaClass.simpleName}")
                // Refresh so a version conflict or state change updates the card cleanly.
                reads.refreshAssistant()
            } finally {
                busy = busy - key
            }
        }
    }

    /** Explicit first Send or read-only Check. Reads, reopening and refresh never call this. */
    fun sendMessage() {
        val key = AssistantUi.SEND_KEY
        if (key in busy) return
        val existing = pending
        if (existing == null) {
            val problem = ui().composerProblem(reads.assistant.value)
            if (problem != null) {
                failures = failures + (key to problem)
                return
            }
        }
        val endpoint = try { deviceEndpoint() } catch (e: Exception) {
            failures = failures + (key to if (existing == null) describe(e) else ORIGINAL_SERVER)
            return
        }
        if (existing != null && existing.endpoint != endpoint) {
            failures = failures + (key to ORIGINAL_SERVER)
            return
        }
        val operation = existing ?: Pending(
            AssistantSubmission(UUID.randomUUID().toString(), trimSubmissionText(draft), replyToId), endpoint, revision,
        ).also { pending = it }
        val action = if (existing == null) SubmissionAction.SUBMIT else SubmissionAction.CHECK
        checkingSubmission = action == SubmissionAction.CHECK
        busy = busy + key
        failures = failures - key
        sendNotice = null
        scope.launch {
            try {
                val result = submission(SubmissionRequest(action, operation.value), operation.endpoint)
                // Raw text equality is insufficient: edits can return to the same words or quote.
                if (pending === operation && revision == operation.revision) {
                    when {
                        result?.submissionId != operation.value.id -> sendNotice = UNCERTAIN
                        result is SubmissionResult.Accepted && submissionUuid(result.observationId) -> {
                            newDraft()
                            draft = ""
                            replyToId = null
                            sendNotice = "Message accepted. Assistant work may still be in progress."
                        }
                        result is SubmissionResult.Refused && action == SubmissionAction.SUBMIT &&
                            (result.code == "assistant-unavailable" ||
                                (result.code == "quote-missing" && operation.value.replyTo != null)) -> {
                            pending = null
                            sendNotice = if (result.code == "quote-missing")
                                "This reply was not sent because the quoted message is unavailable. Choose a visible message or clear the quote."
                            else "This message was not sent because the assistant is unavailable. You can try Send later."
                        }
                        else -> sendNotice = UNCERTAIN
                    }
                }
                log("assistant ${action.wire}: finished")
                if (result is SubmissionResult.Accepted) reads.refreshAssistant()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (pending === operation && revision == operation.revision) sendNotice = UNCERTAIN
                log("assistant ${action.wire}: ${e.javaClass.simpleName}")
            } finally {
                busy = busy - key
            }
        }
    }

    private companion object {
        const val UNCERTAIN = "Delivery is uncertain. Check the original inbox first. Sending again may duplicate this message."
        const val NEW_MESSAGE = "The earlier message may still arrive. Sending again may duplicate it."
        const val ORIGINAL_SERVER = "Restore the original LoR address in Settings to check this submission. It cannot be checked on another server."
    }

    /** Marks inbox messages read up through [latestMessageId]. */
    fun markRead(latestMessageId: String) {
        val key = AssistantUi.READ_KEY
        if (key in busy || latestMessageId.isBlank()) return
        busy = busy + key
        failures = failures - key
        scope.launch {
            try {
                send(AssistantAction.Read(latestMessageId))
                onMarkedRead(latestMessageId)
                log("assistant read $latestMessageId: ok")
                reads.refreshAssistant()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                failures = failures + (key to describe(e))
                log("assistant read $latestMessageId: ${e.javaClass.simpleName}")
            } finally {
                busy = busy - key
            }
        }
    }

    private fun actionName(action: AssistantAction): String = when (action) {
        is AssistantAction.Approve -> "approve"
        is AssistantAction.Later -> "later"
        is AssistantAction.Dismiss -> "dismiss"
        is AssistantAction.Priority -> "priority(${action.priority.wire})"
        is AssistantAction.Answer -> "answer"
        is AssistantAction.Send -> "send"
        is AssistantAction.Read -> "read"
    }
}
