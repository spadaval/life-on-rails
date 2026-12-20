package com.spadaval.lor.quicksend

import com.spadaval.lor.net.ServerSettings
import org.json.JSONObject
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.time.Instant

/** Exact v1 strings and receipts. Errors never include response bodies or settings. */
object NoteProtocol {
    private val uuid = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
    fun id(value: String): String = value.also { require(uuid.matches(it)) }
    private fun trimChar(c: Char) = c in "\u0009\u000a\u000b\u000c\u000d\u0020\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
    fun text(raw: String): String = raw.trim(::trimChar).also { value ->
        require(value.length in 1..8000 && '\u0000' !in value) { "Use 1 to 8,000 characters without NUL." }
        var i = 0
        while (i < value.length) {
            val c = value[i++]
            if (c.isHighSurrogate()) require(i < value.length && value[i++].isLowSurrogate()) { "The Note contains invalid Unicode." }
            else require(!c.isLowSurrogate()) { "The Note contains invalid Unicode." }
        }
    }
    fun device(value: String): String = value.also { require(it.matches(Regex("[a-z0-9-]{1,64}"))) { "Set a device name of 1 to 64 lower-case letters, digits or hyphens." } }
    fun origin(settings: ServerSettings): String {
        require(settings.problem() == null) { "Check LoR settings before saving this Note." }
        val u = settings.deviceUrl("/device/notes/v1")
        val port = u.port.takeIf { it != -1 } ?: u.defaultPort
        return "${u.protocol.lowercase()}://${u.host.lowercase()}:$port"
    }
    fun digest(inbox: String, text: String, device: String): String {
        val hash = MessageDigest.getInstance("SHA-256")
        listOf("1", "note", id(inbox), text, device).forEach {
            val bytes = it.toByteArray(Charsets.UTF_8)
            hash.update(ByteBuffer.allocate(4).putInt(bytes.size).array())
            hash.update(bytes)
        }
        return hash.digest().joinToString("") { "%02x".format(it.toInt() and 255) }
    }
    fun fields(json: JSONObject, vararg names: String) = require(json.keys().asSequence().toSet() == names.toSet())
    fun number(json: JSONObject, name: String): Long {
        val n = json.get(name)
        require(n is Int || n is Long)
        return (n as Number).toLong()
    }
    fun string(json: JSONObject, name: String): String = (json.get(name) as? String) ?: error("Invalid string")
    fun receipt(json: JSONObject): NoteReceipt {
        fields(json, "operation_id", "inbox_id", "request_digest", "accepted_version", "accepted_at")
        val at = string(json, "accepted_at")
        require(at.matches(Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{3}Z")))
        Instant.parse(at)
        return NoteReceipt(id(string(json, "operation_id")), id(string(json, "inbox_id")), string(json, "request_digest").also {
            require(it.matches(Regex("[0-9a-f]{64}")))
        }, number(json, "accepted_version").also { require(it > 0) }, at)
    }
}

data class NoteReceipt(val operation: String, val inbox: String, val digest: String, val version: Long, val at: String) {
    fun json(): JSONObject = JSONObject().put("operation_id", operation).put("inbox_id", inbox).put("request_digest", digest).put("accepted_version", version).put("accepted_at", at)
}
data class NoteCheck(val inbox: String?, val instance: String, val receipt: NoteReceipt?)
interface NoteTransport {
    fun check(operation: String): NoteCheck
    fun save(pending: PendingNote): NoteReceipt
}

// InputStream.readNBytes requires Android 13. Keep the same byte limit on API 31 and 32.
internal fun readNoteReply(input: InputStream): ByteArray {
    val buffer = ByteArray(16_385)
    var size = 0
    while (size < buffer.size) {
        val count = input.read(buffer, size, buffer.size - size)
        if (count == -1) return buffer.copyOf(size)
        require(count > 0)
        size += count
    }
    throw IllegalArgumentException("Note reply too large")
}

class NoteHttp(private val settings: ServerSettings, private val open: (URL) -> HttpURLConnection = { it.openConnection() as HttpURLConnection }) : NoteTransport {
    override fun check(operation: String): NoteCheck {
        val j = request(JSONObject().put("protocol", 1).put("action", "check").put("operation_id", operation))
        NoteProtocol.fields(j, "protocol", "operation_id", "inbox_id", "instance_id", "receipt")
        require(NoteProtocol.number(j, "protocol") == 1L && NoteProtocol.string(j, "operation_id") == operation)
        return NoteCheck(if (j.isNull("inbox_id")) null else NoteProtocol.id(NoteProtocol.string(j, "inbox_id")),
            NoteProtocol.id(NoteProtocol.string(j, "instance_id")), if (j.isNull("receipt")) null else NoteProtocol.receipt(j.getJSONObject("receipt")))
    }
    override fun save(pending: PendingNote): NoteReceipt {
        val j = request(pending.request())
        NoteProtocol.fields(j, "protocol", "receipt")
        require(NoteProtocol.number(j, "protocol") == 1L)
        return NoteProtocol.receipt(j.getJSONObject("receipt"))
    }
    private fun request(body: JSONObject): JSONObject {
        val c = open(settings.deviceUrl("/device/notes/v1"))
        try {
            c.instanceFollowRedirects = false
            c.useCaches = false
            c.connectTimeout = 15_000
            c.readTimeout = 20_000
            c.requestMethod = "POST"
            c.setRequestProperty("Content-Type", "application/json")
            c.setRequestProperty("Accept", "application/json")
            c.setRequestProperty("Cache-Control", "no-store")
            if (settings.cfAccessClientId.isNotEmpty()) {
                c.setRequestProperty("CF-Access-Client-Id", settings.cfAccessClientId)
                c.setRequestProperty("CF-Access-Client-Secret", settings.cfAccessClientSecret)
            }
            c.doOutput = true
            val bytes = body.toString().toByteArray(Charsets.UTF_8)
            c.setFixedLengthStreamingMode(bytes.size)
            c.outputStream.use { it.write(bytes) }
            require(c.responseCode == 200) { "Note result unavailable" }
            val bytesIn = c.inputStream.use(::readNoteReply)
            return JSONObject(bytesIn.toString(Charsets.UTF_8))
        } finally { c.disconnect() }
    }
}
