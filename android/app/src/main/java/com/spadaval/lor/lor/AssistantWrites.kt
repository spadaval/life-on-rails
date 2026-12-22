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
 * (`approve`, `later`, `dismiss`, `priority`, `answer`) and inbox messages plus read.
 *
 * Calls run in the process's [scope] so leaving the Assistant destination or folding never cancels
 * an in-flight action. Each key (work item id, [AssistantUi.SEND_KEY], or [AssistantUi.READ_KEY])
 * runs at most one request at a time; on success `/device/assistant` refreshes immediately. On
 * failure drafts stay intact, and Send repeats an unconfirmed message under the same id, which LoR
 * delivers once. No draft or credential is stored on disk here.
 */
class AssistantWrites(
    private val scope: CoroutineScope,
    private val reads: LorReads,
    private val send: suspend (AssistantAction) -> Unit,
    private val describe: (Exception) -> String,
    private val log: (String) -> Unit,
    private val submission: suspend (SubmissionRequest) -> SubmissionResult?,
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
    private var pending by mutableStateOf<AssistantSubmission?>(null)
    private var sendNotice by mutableStateOf<String?>(null)

    fun ui(): AssistantUi = AssistantUi(
        busy = busy,
        failures = failures,
        draft = draft,
        replyToId = replyToId,
        answerDrafts = answerDrafts,
        refreshing = reads.refreshingAssistant,
        submissionId = pending?.id,
        sendNotice = sendNotice,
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

    /** Changed words or another quote make another message, with its own id. */
    private fun newDraft() {
        sendNotice = null
        pending = null
        failures = failures - AssistantUi.SEND_KEY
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

    /** Sends the draft, or repeats the last send if LoR has not confirmed it. */
    fun sendMessage() {
        val key = AssistantUi.SEND_KEY
        if (key in busy) return
        val message = pending ?: run {
            val problem = ui().composerProblem(reads.assistant.value)
            if (problem != null) {
                failures = failures + (key to problem)
                return
            }
            AssistantSubmission(UUID.randomUUID().toString(), trimSubmissionText(draft), replyToId).also { pending = it }
        }
        busy = busy + key
        failures = failures - key
        sendNotice = null
        scope.launch {
            try {
                val result = submission(SubmissionRequest(message))
                // Edited while sending: the answer is about the earlier message, not this draft.
                if (pending === message) when (result) {
                    is SubmissionResult.Accepted -> {
                        newDraft()
                        draft = ""
                        replyToId = null
                        sendNotice = "Sent. Replies arrive here."
                    }
                    is SubmissionResult.Refused -> {
                        newDraft()
                        sendNotice = if (result.code == "quote-missing")
                            "Not sent. The message you're replying to is gone. Remove the quote or choose another."
                        else "Not sent. The assistant is unavailable right now. Try again in a minute."
                    }
                    is SubmissionResult.Conflict -> {
                        newDraft()
                        sendNotice = "Not sent. Press Send again."
                    }
                    is SubmissionResult.Uncertain, null -> sendNotice = UNCONFIRMED
                }
                log("assistant send: ${result?.let { it::class.simpleName } ?: "no answer"}")
                if (result is SubmissionResult.Accepted) reads.refreshAssistant()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (pending === message) {
                    failures = failures + (key to describe(e))
                    sendNotice = UNCONFIRMED
                }
                log("assistant send: ${e.javaClass.simpleName}")
            } finally {
                busy = busy - key
            }
        }
    }

    private companion object {
        const val UNCONFIRMED = "LoR didn't confirm this message. Press Send again. It can't arrive twice."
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
