package com.spadaval.lor.lor

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlin.time.Instant

/*
 * LoR's `/device/assistant` contract (lor-112k): prioritized work queue for T3 follow-through
 * and two-way assistant inbox, plus state-appropriate action rules, POST JSON encoding, and calm
 * notification planning. Pure common Kotlin so Android and WasmJS tests cover all of it.
 */

/** Lifecycle state of a work queue item. */
enum class WorkState(val wire: String, val label: String) {
    PROPOSED("proposed", "Proposed"),
    READY("ready", "Ready"),
    RUNNING("running", "Running"),
    NEEDS_YOU("needs_you", "Needs you"),
    LATER("later", "Later"),
    DONE("done", "Done"),
    DISMISSED("dismissed", "Dismissed");

    /** Open states are everything except done and dismissed. */
    val isOpen: Boolean get() = this != DONE && this != DISMISSED

    /** `approve` is allowed for `proposed` and `later` only. */
    val canApprove: Boolean get() = this == PROPOSED || this == LATER

    /** `later` is allowed for `proposed`, `ready`, and `needs_you` only. */
    val canLater: Boolean get() = this == PROPOSED || this == READY || this == NEEDS_YOU

    /** `dismiss` is allowed for `proposed`, `ready`, `needs_you`, and `later`. */
    val canDismiss: Boolean get() = this == PROPOSED || this == READY || this == NEEDS_YOU || this == LATER

    /** `priority` is allowed for open items excluding `running`. */
    val canChangePriority: Boolean get() = isOpen && this != RUNNING

    /** `answer` is allowed for `needs_you` only (answers and queues). */
    val canAnswer: Boolean get() = this == NEEDS_YOU

    companion object {
        fun of(wire: String): WorkState? = entries.firstOrNull { it.wire == wire }
    }
}

/** Priority of a work queue item. */
enum class WorkPriority(val wire: String, val label: String) {
    HIGH("high", "High"),
    NORMAL("normal", "Normal"),
    LOW("low", "Low");

    companion object {
        fun of(wire: String): WorkPriority? = entries.firstOrNull { it.wire == wire }
    }
}

/** Direction of an assistant inbox message: `in` (from owner) or `out` (from assistant). */
enum class MessageDirection(val wire: String) {
    IN("in"),
    OUT("out");

    companion object {
        fun of(wire: String): MessageDirection? = entries.firstOrNull { it.wire == wire }
    }
}

/**
 * `GET /device/assistant`: prioritized work queue, oldest-first two-way messages, and unread count.
 */
data class LorAssistant(
    val work: List<Work> = emptyList(),
    val messages: List<Message> = emptyList(),
    val unread: Int = 0,
) {
    data class Work(
        val id: String,
        val title: String,
        val state: WorkState,
        val priority: WorkPriority,
        val why: String,
        val sourceThread: String? = null,
        val sourceLink: String? = null,
        val project: String? = null,
        val result: String? = null,
        val workerThread: String? = null,
        val updatedAt: Instant,
        val version: Int,
    )

    data class Message(
        val id: String,
        val t: Instant,
        val direction: MessageDirection,
        val text: String,
        val thread: String? = null,
        val read: Boolean = false,
    )

    val needsYouCount: Int get() = work.count { it.state == WorkState.NEEDS_YOU }
    val proposedCount: Int get() = work.count { it.state == WorkState.PROPOSED }
    val runningCount: Int get() = work.count { it.state == WorkState.RUNNING }
    val readyCount: Int get() = work.count { it.state == WorkState.READY }
    val openWork: List<Work> get() = work.filter { it.state.isOpen }
    val closedWork: List<Work> get() = work.filter { !it.state.isOpen }

    /** Items or messages needing the owner's attention right now. */
    val attentionCount: Int get() = unread.coerceAtLeast(0) + needsYouCount + proposedCount

    /** Latest message id (messages are ordered oldest first), used for `action: "read"`. */
    val latestMessageId: String? get() = messages.lastOrNull()?.id

    /** Latest unread message id for `action: "read"` (preferring latest unread assistant message, falling back to latest message). */
    val latestUnreadMessageId: String?
        get() = latestUnreadAssistantMessage?.id ?: messages.lastOrNull { !it.read }?.id ?: latestMessageId

    /** Latest unread message from the assistant, if any. */
    val latestUnreadAssistantMessage: Message?
        get() = messages.lastOrNull { it.direction == MessageDirection.OUT && !it.read }

    /** Latest message from the assistant, read or unread. */
    val latestAssistantMessage: Message?
        get() = messages.lastOrNull { it.direction == MessageDirection.OUT }

    companion object {
        fun parse(text: String): LorAssistant = parse(Json.parseToJsonElement(text).jsonObject)

        fun parse(o: JsonObject): LorAssistant = LorAssistant(
            work = o.array("work").map { parseWork(it.jsonObject) },
            messages = o.array("messages").map { parseMessage(it.jsonObject) },
            unread = o.int("unread"),
        )

        private fun parseWork(o: JsonObject): Work {
            val stateWire = o.string("state")
            val state = WorkState.of(stateWire)
                ?: throw IllegalArgumentException("unknown work state: $stateWire")
            val priorityWire = o.string("priority")
            val priority = WorkPriority.of(priorityWire)
                ?: throw IllegalArgumentException("unknown work priority: $priorityWire")
            return Work(
                id = o.string("id"),
                title = o.string("title"),
                state = state,
                priority = priority,
                why = o.string("why"),
                sourceThread = o.str("source_thread"),
                sourceLink = o.str("source_link"),
                project = o.str("project"),
                result = o.str("result"),
                workerThread = o.str("worker_thread"),
                updatedAt = Instant.parse(o.string("updated_at")),
                version = o.int("version"),
            )
        }

        private fun parseMessage(o: JsonObject): Message {
            val dirWire = o.string("direction")
            val direction = MessageDirection.of(dirWire)
                ?: throw IllegalArgumentException("unknown message direction: $dirWire")
            return Message(
                id = o.string("id"),
                t = Instant.parse(o.string("t")),
                direction = direction,
                text = o.string("text"),
                thread = o.str("thread"),
                read = o.bool("read"),
            )
        }

        private fun JsonObject.array(key: String): JsonArray = getValue(key).jsonArray
        private fun JsonObject.string(key: String): String = getValue(key).jsonPrimitive.content
        private fun JsonObject.str(key: String): String? =
            this[key]?.takeUnless { it is JsonNull }?.jsonPrimitive?.content?.takeIf { it.isNotEmpty() }
        private fun JsonObject.int(key: String): Int = getValue(key).jsonPrimitive.int
        private fun JsonObject.bool(key: String): Boolean = getValue(key).jsonPrimitive.boolean
    }
}

/**
 * Every `POST /device/assistant` payload defined by the contract.
 */
sealed interface AssistantAction {
    data class Approve(val id: String, val version: Int) : AssistantAction
    data class Later(val id: String, val version: Int) : AssistantAction
    data class Dismiss(val id: String, val version: Int) : AssistantAction
    data class Priority(val id: String, val version: Int, val priority: WorkPriority) : AssistantAction
    data class Answer(val id: String, val version: Int, val text: String) : AssistantAction
    data class Send(val text: String, val replyTo: String? = null) : AssistantAction
    data class Read(val id: String) : AssistantAction

    /** Whether a work action is permitted for [work]'s current state (and non-empty answer text). */
    fun isAllowedFor(work: LorAssistant.Work): Boolean = when (this) {
        is Approve -> id == work.id && work.state.canApprove
        is Later -> id == work.id && work.state.canLater
        is Dismiss -> id == work.id && work.state.canDismiss
        is Priority -> id == work.id && work.state.canChangePriority
        is Answer -> id == work.id && work.state.canAnswer && text.isNotBlank()
        is Send, is Read -> true
    }

    /** Exact JSON object for `POST /device/assistant`. */
    fun toJsonObject(): JsonObject = when (this) {
        is Approve -> buildJsonObject {
            put("action", "approve")
            put("id", id)
            put("version", version)
        }
        is Later -> buildJsonObject {
            put("action", "later")
            put("id", id)
            put("version", version)
        }
        is Dismiss -> buildJsonObject {
            put("action", "dismiss")
            put("id", id)
            put("version", version)
        }
        is Priority -> buildJsonObject {
            put("action", "priority")
            put("id", id)
            put("version", version)
            put("priority", priority.wire)
        }
        is Answer -> buildJsonObject {
            put("action", "answer")
            put("id", id)
            put("version", version)
            put("text", text)
        }
        is Send -> buildJsonObject {
            put("action", "send")
            put("text", text)
            if (replyTo != null) put("reply_to", replyTo)
        }
        is Read -> buildJsonObject {
            put("action", "read")
            put("id", id)
        }
    }

    fun toJson(): String = toJsonObject().toString()
}

/**
 * Pure notification planner for new assistant inbox messages: avoids repeating alerts for a
 * message already notified, clears when unread drops to zero, and collects previews for multi-message
 * notifications.
 */
object AssistantAlerts {
    sealed interface AlertPlan {
        /** No unread assistant messages remain; cancel any active notification. */
        data object Clear : AlertPlan
        /** Unread messages exist, but the latest unread assistant message was already notified. */
        data object Keep : AlertPlan
        /** Post or update the notification and remember [latestId] once posted. */
        data class Notify(
            val latestId: String,
            val unreadCount: Int,
            val title: String,
            val latestText: String,
            val previewLines: List<String>,
        ) : AlertPlan
    }

    fun plan(assistant: LorAssistant, lastNotifiedId: String?, visible: Boolean = false): AlertPlan {
        if (assistant.unread <= 0) return AlertPlan.Clear
        val unreadOut = assistant.messages.filter { it.direction == MessageDirection.OUT && !it.read }
        val latest = unreadOut.lastOrNull() ?: return AlertPlan.Clear
        if (visible || latest.id == lastNotifiedId) return AlertPlan.Keep
        val count = maxOf(assistant.unread, unreadOut.size)
        val title = if (count == 1) "Assistant" else "Assistant ($count unread)"
        val previews = unreadOut.takeLast(4).map { it.text.trim() }.filter { it.isNotEmpty() }
        return AlertPlan.Notify(
            latestId = latest.id,
            unreadCount = count,
            title = title,
            latestText = latest.text.trim(),
            previewLines = previews.ifEmpty { listOf(latest.text) },
        )
    }
}

/**
 * Parses a T3 thread URI such as `t3-thread://v2/<envId>/<threadId>` or `t3-thread://v1/<threadId>`
 * into `(environmentId, threadId)`, or null when [raw] is not a `t3-thread://` link.
 */
fun parseT3ThreadLink(raw: String?): Pair<String?, String>? {
    val trimmed = raw?.trim() ?: return null
    if (!trimmed.startsWith("t3-thread://")) return null
    val rest = trimmed.removePrefix("t3-thread://").substringBefore('?').substringBefore('#')
    val segments = rest.split('/').filter { it.isNotEmpty() }
    if (segments.size < 2) return null
    return when {
        segments[0] == "v2" && segments.size >= 3 -> segments[1] to segments[2]
        else -> null to segments.last()
    }
}
