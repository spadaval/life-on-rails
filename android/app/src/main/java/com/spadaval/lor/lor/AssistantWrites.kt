package com.spadaval.lor.lor

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.spadaval.lor.net.LorReads
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/**
 * Process-scoped writes and drafts for `/device/assistant` (lor-112k): work queue decisions
 * (`approve`, `later`, `dismiss`, `priority`, `answer`) and two-way inbox (`send`, `read`).
 *
 * Calls run in the process's [scope] so leaving the Assistant destination or folding never cancels
 * an in-flight action. Each key (work item id, [AssistantUi.SEND_KEY], or [AssistantUi.READ_KEY])
 * runs at most one request at a time; on success `/device/assistant` refreshes immediately. On
 * failure drafts stay intact and the server's message is shown under the card or composer.
 */
class AssistantWrites(
    private val scope: CoroutineScope,
    private val reads: LorReads,
    private val send: suspend (AssistantAction) -> Unit,
    private val describe: (Exception) -> String,
    private val log: (String) -> Unit,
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

    fun ui(): AssistantUi = AssistantUi(
        busy = busy,
        failures = failures,
        draft = draft,
        replyToId = replyToId,
        answerDrafts = answerDrafts,
        refreshing = reads.refreshingAssistant,
    )

    fun editAnswer(workId: String, text: String) {
        answerDrafts = if (text.isEmpty()) answerDrafts - workId else answerDrafts + (workId to text)
        failures = failures - workId
    }

    fun editDraft(text: String) {
        draft = text
        failures = failures - AssistantUi.SEND_KEY
    }

    fun selectReplyTo(messageId: String?) {
        replyToId = messageId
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

    /** Sends the current inbox [draft], optionally replying to [replyToId]. */
    fun sendMessage() {
        val key = AssistantUi.SEND_KEY
        if (key in busy) return
        val before = draft
        val text = before.trim()
        if (text.isEmpty()) return
        val targetReply = replyToId
        busy = busy + key
        failures = failures - key
        scope.launch {
            try {
                send(AssistantAction.Send(text = text, replyTo = targetReply))
                if (draft == before) draft = ""
                if (replyToId == targetReply) replyToId = null
                log("assistant send: ok")
                reads.refreshAssistant()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                failures = failures + (key to describe(e))
                log("assistant send: ${e.javaClass.simpleName}")
            } finally {
                busy = busy - key
            }
        }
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
