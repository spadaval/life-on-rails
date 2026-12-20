package com.spadaval.lor.quicksend

import com.spadaval.lor.net.ServerSettings
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL

class NoteProtocolTest {
    private val op = "00000000-0000-4000-8000-000000000300"
    private val inbox = "00000000-0000-4000-8000-000000000108"
    private val instance = "00000000-0000-4000-8000-000000000400"
    @Test fun commonServerVectorsAndEcmaTrimWithoutNormalization() {
        val vectors = JSONArray(javaClass.getResource("/digest-vectors.json")!!.readText())
        for (i in 0 until vectors.length()) {
            val v = vectors.getJSONObject(i); val r = v.getJSONObject("request")
            assertEquals(v.getString("digest"), NoteProtocol.digest(r.getString("inbox_id"), r.getString("text"), r.getString("device")))
            assertEquals(r.getString("text"), NoteProtocol.text(r.getString("text")))
        }
        assertEquals("雪\r\n🛤️\u200b", NoteProtocol.text("\ufeff\u00a0雪\r\n🛤️\u200b\u2028"))
        assertEquals("😀".repeat(4000), NoteProtocol.text("😀".repeat(4000)))
        assertThrows(IllegalArgumentException::class.java) { NoteProtocol.text("😀".repeat(4001)) }
        assertEquals("\u0085x\u0085", NoteProtocol.text("\u0085x\u0085"))
    }
    private class Conn(url: URL, val reply: String, val status: Int) : HttpURLConnection(url) {
        val sent = ByteArrayOutputStream()
        override fun connect() {}
        override fun disconnect() {}
        override fun usingProxy() = false
        override fun getResponseCode() = status
        override fun getInputStream() = reply.byteInputStream()
        override fun getOutputStream() = sent
    }
    @Test fun exactWireNoRedirectsAndNoFallbackForOldServerGenericOrAlteredReply() {
        for ((reply, status) in listOf("{}" to 404, "{\"ok\":true}" to 200, "{}" to 302,
            """{"protocol":2,"operation_id":"$op","inbox_id":"$inbox","instance_id":"$instance","receipt":null}""" to 200,
            """{"protocol":1,"operation_id":"$op","inbox_id":"$inbox","instance_id":"$instance","receipt":null,"extra":1}""" to 200)) {
            val calls = mutableListOf<Conn>()
            val client = NoteHttp(ServerSettings("https://fictional.example", "fixture-id", "fixture-secret")) { Conn(it, reply, status).also(calls::add) }
            assertThrows(Exception::class.java) { client.check(op) }
            assertEquals(1, calls.size)
            val c = calls.single()
            assertEquals("https://fictional.example/device/notes/v1", c.url.toString())
            assertFalse(c.instanceFollowRedirects)
            assertEquals("application/json", c.getRequestProperty("Content-Type"))
            assertEquals("fixture-id", c.getRequestProperty("CF-Access-Client-Id"))
            val j = JSONObject(c.sent.toString("UTF-8"))
            assertEquals(setOf("protocol", "action", "operation_id"), j.keys().asSequence().toSet())
            assertEquals(op, j.getString("operation_id"))
        }
    }
    @Test fun fragmentedRepliesStopAtTheFirstByteAboveTheLimit() {
        val payload = ByteArray(16_384) { (it % 253).toByte() }
        fun fragmented(bytes: ByteArray) = object : ByteArrayInputStream(bytes) {
            override fun read(b: ByteArray, off: Int, len: Int): Int = super.read(b, off, minOf(len, 13))
        }
        assertArrayEquals(payload, readNoteReply(fragmented(payload)))
        assertEquals(0, readNoteReply(fragmented(byteArrayOf())).size)
        val oversize = fragmented(payload + ByteArray(4))
        assertThrows(IllegalArgumentException::class.java) { readNoteReply(oversize) }
        assertEquals(3, oversize.available())
    }

    @Test fun strictReceiptFieldsAndRequestRoundtrip() {
        val p = PendingNote(op, "雪\r\n\"quoted\"", "fictional-phone", "https://fictional.example:443", 2, inbox, instance, true)
        val r = NoteReceipt(op, inbox, NoteProtocol.digest(inbox, p.text, p.device), 8, "2026-12-20T12:00:00.000Z")
        assertTrue(p.matches(r)); assertFalse(p.matches(r.copy(operation = instance)))
        for (bad in listOf(r.json().put("accepted_version", "8"), r.json().put("accepted_at", "yesterday"), r.json().put("extra", true))) {
            assertThrows(Exception::class.java) { NoteProtocol.receipt(bad) }
        }
        val record = NoteRecord("newer", 4, p.copy(receipt = r), r)
        assertEquals(record, NoteRecord.decode(record.encode()))
        assertFalse(record.encode().contains("secret"))
        lateinit var conn: Conn
        val client = NoteHttp(ServerSettings("https://fictional.example")) { Conn(it, JSONObject().put("protocol", 1).put("receipt", r.json()).toString(), 200).also { conn = it } }
        assertEquals(r, client.save(p))
        assertEquals(p.request().toString(), conn.sent.toString("UTF-8"))
    }
}
