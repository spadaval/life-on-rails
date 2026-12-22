package com.spadaval.lor.lor

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

/** Versioned inbox operations. Neither this model nor a Check can become a legacy send. */
enum class SubmissionAction(val wire: String) {
    SUBMIT("submission-submit"), CHECK("submission-check"),
}

data class AssistantSubmission(val id: String, val text: String, val replyTo: String?) {
    init {
        require(submissionUuid(id) && (replyTo == null || submissionUuid(replyTo)))
        require(submissionTextProblem(text) == null && trimSubmissionText(text) == text)
    }
}

data class SubmissionRequest(val action: SubmissionAction, val submission: AssistantSubmission) {
    fun toJson(): String = buildJsonObject {
        put("version", 1)
        put("action", action.wire)
        put("submission", buildJsonObject {
            put("id", submission.id)
            put("origin", "app")
            put("text", submission.text)
            put("reply_to", submission.replyTo?.let(::JsonPrimitive) ?: JsonNull)
        })
    }.toString()

    companion object {
        /** The app boundary refuses dashboard context, missing nulls and unknown fields. */
        fun parse(raw: String): SubmissionRequest? = runCatching {
            val o = Json.parseToJsonElement(raw).jsonObject
            require(o.keys == setOf("version", "action", "submission") && o.versionOne())
            val action = SubmissionAction.entries.single { it.wire == o.string("action") }
            val s = o.getValue("submission").jsonObject
            require(s.keys == setOf("id", "origin", "text", "reply_to") && s.string("origin") == "app")
            val quote = if (s.getValue("reply_to") == JsonNull) null else s.string("reply_to")
            SubmissionRequest(action, AssistantSubmission(s.string("id"), trimSubmissionText(s.string("text")), quote))
        }.getOrNull()
    }
}

sealed interface SubmissionResult {
    val submissionId: String
    data class Accepted(override val submissionId: String, val observationId: String) : SubmissionResult
    data class Uncertain(override val submissionId: String) : SubmissionResult
    data class Conflict(override val submissionId: String) : SubmissionResult
    data class Refused(override val submissionId: String, val code: String) : SubmissionResult

    companion object {
        /** Only a strict, matching result is evidence. A Check cannot grant preflight retry authority. */
        fun parse(raw: String, expectedId: String, action: SubmissionAction): SubmissionResult? = runCatching {
            val o = Json.parseToJsonElement(raw).jsonObject
            // V1 replies are flat. Every string is a fixed term or a UUID.
            // Each colon belongs to one field, including ones the map would overwrite.
            require(raw.count { it == ':' } == o.size)
            require(o.versionOne() && o.string("submission_id") == expectedId && submissionUuid(expectedId))
            val base = setOf("version", "submission_id", "outcome")
            when (o.string("outcome")) {
                "accepted" -> {
                    require(o.keys == base + "observation_id")
                    Accepted(expectedId, o.string("observation_id").also { require(submissionUuid(it)) })
                }
                "uncertain" -> { require(o.keys == base); Uncertain(expectedId) }
                "conflict" -> { require(o.keys == base); Conflict(expectedId) }
                "refused" -> {
                    require(action == SubmissionAction.SUBMIT && o.keys == base + setOf("phase", "code"))
                    require(o.string("phase") == "preflight")
                    Refused(expectedId, o.string("code").also { require(it in setOf("assistant-unavailable", "quote-missing")) })
                }
                else -> error("Unknown outcome")
            }
        }.getOrNull()
    }
}

// Matches the server's Zod UUID rule, including UUIDv8 observations and the nil/max UUIDs.
private val uuid = Regex("([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)")
fun submissionUuid(value: String): Boolean = uuid.matches(value)

/** JavaScript String.trim whitespace, rather than the JVM's broader Unicode whitespace set. */
fun trimSubmissionText(value: String): String = value.trim {
    it in '\u0009'..'\u000d' || it in " \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
}

fun submissionTextProblem(value: String): String? {
    val text = trimSubmissionText(value)
    if (text.isEmpty()) return "Write a message first."
    if (text.length > 16000) return "This message is too long. Shorten it before sending."
    var i = 0
    while (i < text.length) {
        val c = text[i++]
        if (c == '\u0000') return "Remove the unsupported character from the message."
        if (c in '\ud800'..'\udbff') {
            if (i == text.length || text[i++] !in '\udc00'..'\udfff') return "Remove the unsupported character from the message."
        } else if (c in '\udc00'..'\udfff') return "Remove the unsupported character from the message."
    }
    return null
}

private fun JsonObject.string(key: String): String = getValue(key).jsonPrimitive.let {
    require(it.isString)
    it.content
}
private fun JsonObject.versionOne(): Boolean = (this["version"] as? JsonPrimitive)?.let {
    !it.isString && it.doubleOrNull == 1.0
} == true
