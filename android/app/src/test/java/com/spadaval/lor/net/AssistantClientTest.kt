package com.spadaval.lor.net

import com.spadaval.lor.agent.ServiceState
import com.spadaval.lor.lor.AssistantAction
import com.spadaval.lor.lor.LorAssistant
import com.spadaval.lor.lor.WorkPriority
import com.spadaval.lor.lor.WorkState
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL

@OptIn(ExperimentalCoroutinesApi::class)
class AssistantClientTest {
    private class MockConn(url: URL, val reply: String = "{\"ok\":true}", val status: Int = 200) : HttpURLConnection(url) {
        val sentBody = ByteArrayOutputStream()
        override fun connect() {}
        override fun disconnect() {}
        override fun usingProxy() = false
        override fun getResponseCode() = status
        override fun getInputStream() = reply.byteInputStream()
        override fun getErrorStream() = reply.byteInputStream()
        override fun getOutputStream() = sentBody
    }

    private val settings = ServerSettings("https://lor.example", "cf-id", "cf-secret", "", "")

    private val payload = """
        {
          "work": [
            {
              "id": "w-1",
              "title": "Check PR feedback",
              "state": "proposed",
              "priority": "high",
              "why": "Open review comments waiting",
              "source_thread": "t-10",
              "source_link": "https://github.com/example/pr/1",
              "project": "lor",
              "result": null,
              "worker_thread": null,
              "updated_at": "2026-12-16T06:00:00Z",
              "version": 1
            }
          ],
          "messages": [
            {
              "id": "m-1",
              "t": "2026-12-16T06:00:00Z",
              "direction": "out",
              "text": "Found 1 item to review.",
              "thread": "t-10",
              "read": false
            }
          ],
          "unread": 1
        }
    """.trimIndent()

    @Test
    fun getAssistantFetchesAndParsesContract() {
        lateinit var conn: MockConn
        val client = LorClient(settings) { url -> MockConn(url, payload, 200).also { conn = it } }
        val result = client.assistant()
        assertEquals("https://lor.example/device/assistant", conn.url.toString())
        assertEquals("GET", conn.requestMethod)
        assertEquals("cf-id", conn.getRequestProperty("CF-Access-Client-Id"))
        assertEquals(1, result.work.size)
        assertEquals(WorkState.PROPOSED, result.work[0].state)
        assertEquals(1, result.unread)
    }

    @Test
    fun postAssistantSendsActionJsonAndHandlesOkAndRefusal() {
        lateinit var conn: MockConn
        val client = LorClient(settings) { url -> MockConn(url, """{"ok":true}""", 200).also { conn = it } }
        client.assistantAction(AssistantAction.Priority("w-1", 3, WorkPriority.HIGH))
        assertEquals("https://lor.example/device/assistant", conn.url.toString())
        assertEquals("POST", conn.requestMethod)
        val body = JSONObject(conn.sentBody.toString())
        assertEquals("priority", body.getString("action"))
        assertEquals("w-1", body.getString("id"))
        assertEquals(3, body.getInt("version"))
        assertEquals("high", body.getString("priority"))

        val conflict = LorClient(settings) { url ->
            MockConn(url, """{"error":{"message":"version mismatch, refresh and try again"}}""", 409)
        }
        val err = assertThrows(LorFailure::class.java) {
            conflict.assistantAction(AssistantAction.Approve("w-1", 1))
        }
        assertEquals(ServiceState.Offline, err.state)
        assertEquals("version mismatch, refresh and try again.", LorClient.describe(err))

        val auth = LorClient(settings) { url ->
            MockConn(url, """{"error":{"message":"unauthorized"}}""", 403)
        }
        val authErr = assertThrows(LorFailure::class.java) {
            auth.assistantAction(AssistantAction.Send("hi"))
        }
        assertEquals(ServiceState.AuthRequired, authErr.state)
    }

    @Test
    fun lorReadsHoldsAssistantIndependentlyAndTriggersCallback() = runTest {
        fun json(name: String) = JSONObject(javaClass.classLoader!!.getResource("lor/$name")!!.readText())
        val home = DeviceHome.parse(json("home-queue.json"))
        val tasks = DeviceTasks.parse(json("tasks.json"))
        val people = DevicePeople.parse(json("people.json"))
        val assistant = LorAssistant.parse(payload)
        val log = mutableListOf<String>()
        val seen = mutableListOf<LorAssistant>()
        val reads = LorReads(
            backgroundScope,
            fetchHome = { home },
            fetchTasks = { tasks },
            fetchPeople = { people },
            describe = { it.message ?: "?" },
            clock = { testScheduler.currentTime },
            log = { log += "${testScheduler.currentTime / 1000} ${it.substringBefore(":")}" },
            fetchAssistant = { assistant },
            onAssistantRead = { seen += it },
        )

        val homeOnly = launch { reads.hold(lists = false, assistant = false) }
        runCurrent()
        assertEquals(listOf("0 read /device/home"), log)
        assertTrue(seen.isEmpty())

        advanceTimeBy(15_000)
        val withAssistant = launch { reads.hold(lists = false, assistant = true) }
        runCurrent()
        assertEquals(listOf("0 read /device/home", "15 read /device/assistant"), log)
        assertEquals(assistant, reads.assistant.value)
        assertEquals(1, seen.size)

        // Manual refresh reads assistant immediately.
        reads.refreshAssistant()
        runCurrent()
        assertEquals(listOf("0 read /device/home", "15 read /device/assistant", "15 read /device/assistant"), log)
        assertEquals(2, seen.size)

        withAssistant.cancel()
        homeOnly.cancel()
    }
}
