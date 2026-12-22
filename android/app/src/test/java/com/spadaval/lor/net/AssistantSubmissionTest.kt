package com.spadaval.lor.net

import com.spadaval.lor.agent.ServiceState
import com.spadaval.lor.lor.*
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

class AssistantSubmissionTest {
    private val id = "10000000-0000-4000-8000-000000000001"
    private val observation = "9110ddf0-6360-829a-a755-158c2efd085f"
    private val settings = ServerSettings("https://lor.example", "fixture-id", "fixture-secret")
    private val endpoint = "https://lor.example/device/assistant"
    private val request = SubmissionRequest(SubmissionAction.SUBMIT, AssistantSubmission(id, "Paper moon", null))
    private fun accepted() = """{"version":1,"submission_id":"$id","outcome":"accepted","observation_id":"$observation"}"""
    private fun refused() = """{"version":1,"submission_id":"$id","outcome":"refused","phase":"preflight","code":"assistant-unavailable"}"""

    @Test
    fun aBadAssistantAddressGivesSetupGuidanceBeforeSending() {
        val client = LorClient(ServerSettings("not a url")) { error("unexpected connection") }
        val before = assertThrows(LorFailure::class.java) { client.assistantEndpoint() }
        val onSend = assertThrows(LorFailure::class.java) { client.assistantSubmission(request, endpoint) }
        for (error in listOf(before, onSend)) {
            assertEquals(ServiceState.Unconfigured, LorClient.state(error))
            assertEquals("Enter an HTTP or HTTPS server address.", LorClient.describe(error))
        }
        assertEquals(endpoint, LorClient(settings).assistantEndpoint())
    }

    private class Conn(url: URL, val status: Int, val body: String) : HttpURLConnection(url) {
        val sent = ByteArrayOutputStream()
        var disconnected = false
        override fun connect() {}
        override fun disconnect() { disconnected = true }
        override fun usingProxy() = false
        override fun getResponseCode() = status
        override fun getInputStream() = body.byteInputStream()
        override fun getErrorStream() = body.byteInputStream()
        override fun getOutputStream() = sent
    }

    @Test fun sharedServerVectorsApplyAtTheAppBoundary() {
        // Gradle's app project working directory; fixtures travel with android/ on the build host.
        val vectors = Json.parseToJsonElement(File("../fixtures/assistant-submission-v1.json").readText()).jsonObject
        for (v in vectors.getValue("valid_requests").jsonArray) {
            val row = v.jsonObject
            val raw = row.getValue("request")
            val isApp = raw.jsonObject.getValue("submission").jsonObject.getValue("origin").jsonPrimitive.content == "app"
            assertEquals(row["name"].toString(), isApp, SubmissionRequest.parse(raw.toString()) != null)
            if (isApp) {
                val parsed = SubmissionRequest.parse(raw.toString())!!
                assertEquals(parsed, SubmissionRequest.parse(parsed.toJson()))
                assertTrue(Json.parseToJsonElement(parsed.toJson()).jsonObject.getValue("submission").jsonObject.containsKey("reply_to"))
            }
        }
        for (v in vectors.getValue("invalid_requests").jsonArray) {
            val row = v.jsonObject
            assertNull(row["name"].toString(), SubmissionRequest.parse(row.getValue("request").toString()))
        }
        for (valid in listOf(true, false)) {
            val key = if (valid) "valid_results" else "invalid_results"
            for (v in vectors.getValue(key).jsonArray) {
                val row = v.jsonObject
                val raw = row.getValue("result").toString()
                val expected = row.getValue("expected_id").jsonPrimitive.content
                assertEquals(row["name"].toString(), valid, SubmissionResult.parse(raw, expected, SubmissionAction.SUBMIT) != null)
                // Even an otherwise valid preflight refusal cannot turn Check back into Send.
                val refusal = (row["result"] as? JsonObject)?.get("outcome") == JsonPrimitive("refused")
                assertEquals(row["name"].toString(), valid && !refusal, SubmissionResult.parse(raw, expected, SubmissionAction.CHECK) != null)
            }
        }
        for (v in vectors.getValue("text_boundaries").jsonArray) {
            val row = v.jsonObject
            val text = row.getValue("unit").jsonPrimitive.content.repeat(row.getValue("repeat").jsonPrimitive.int) + row.getValue("suffix").jsonPrimitive.content
            assertEquals(row["name"].toString(), row.getValue("valid").jsonPrimitive.boolean, submissionTextProblem(text) == null)
        }
        for (v in vectors.getValue("utf16_boundaries").jsonArray) {
            val row = v.jsonObject
            val text = row.getValue("units").jsonArray.map { it.jsonPrimitive.int.toChar() }.joinToString("")
            assertEquals(row["name"].toString(), row.getValue("valid").jsonPrimitive.boolean, submissionTextProblem(text) == null)
        }
    }

    @Test fun transportSendsNestedPayloadAndExplicitNullUsingExistingAccess() {
        lateinit var conn: Conn
        val client = LorClient(settings) { url -> Conn(url, 200, accepted()).also { conn = it } }
        assertEquals(SubmissionResult.Accepted(id, observation), client.assistantSubmission(request, endpoint))
        assertEquals(endpoint, conn.url.toExternalForm())
        assertEquals("POST", conn.requestMethod)
        assertEquals("fixture-id", conn.getRequestProperty("CF-Access-Client-Id"))
        assertEquals("fixture-secret", conn.getRequestProperty("CF-Access-Client-Secret"))
        val wire = Json.parseToJsonElement(conn.sent.toString()).jsonObject
        assertEquals(request, SubmissionRequest.parse(wire.toString()))
        assertEquals(JsonNull, wire.getValue("submission").jsonObject["reply_to"])
        assertFalse(wire.containsKey("text")) // Old server work/send parser cannot dispatch this.
        assertFalse(conn.instanceFollowRedirects)
        assertTrue(conn.disconnected)
    }

    @Test fun onlyTypedOriginalSubmitRefusalAuthorizesRetry() {
        val original = LorClient(settings) { Conn(it, 409, refused()) }
        assertEquals(SubmissionResult.Refused(id, "assistant-unavailable"), original.assistantSubmission(request, endpoint))
        assertNull(original.assistantSubmission(request.copy(action = SubmissionAction.CHECK), endpoint))
        for ((status, body) in listOf(
            200 to """{"ok":true}""", // Generic success from an incompatible server.
            409 to """{"error":{"message":"not configured"}}""",
            409 to refused().replace(id, "20000000-0000-4000-8000-000000000001"),
            202 to """{"version":1,"submission_id":"$id","outcome":"uncertain"}""",
            409 to """{"version":1,"submission_id":"$id","outcome":"conflict"}""",
        )) {
            val result = LorClient(settings) { Conn(it, status, body) }.assistantSubmission(request, endpoint)
            assertFalse(result is SubmissionResult.Accepted || result is SubmissionResult.Refused)
        }
        for (status in listOf(400, 401, 403, 500)) {
            assertThrows(LorFailure::class.java) {
                LorClient(settings) { Conn(it, status, refused()) }.assistantSubmission(request, endpoint)
            }
        }
    }

    @Test fun repeatedFieldsCannotGrantPermissionToRetryOrAcknowledge() {
        for ((status, body) in listOf(
            200 to accepted().replace("\"outcome\"", "\"outcome\":\"uncertain\",\"outcome\""),
            409 to refused().replace("\"outcome\"", "\"outcome\":\"conflict\",\"outcome\""),
            409 to refused().replace("\"outcome\"", "\"outcome\":\"conflict\",\"\\u006futcome\""),
        )) {
            val result = LorClient(settings) { Conn(it, status, body) }.assistantSubmission(request, endpoint)
            assertNull(result)
        }
    }

    @Test fun statusAndResultMustAgreeBeforeAcceptanceOrAnotherSend() {
        for ((status, body) in listOf(
            200 to refused(), 202 to refused(), 202 to accepted(), 409 to accepted(),
        )) {
            val result = LorClient(settings) { Conn(it, status, body) }.assistantSubmission(request, endpoint)
            assertNull(result)
        }
    }

    @Test fun onlyOneCompleteJsonReplyCanAcknowledgeOrReleaseTheDraft() {
        // The platform's JSONObject constructor can ignore trailing input
        // and accepts some values that aren't JSON on the wire.
        for ((status, body) in listOf(
            200 to (accepted() + " incomplete"),
            200 to accepted().replace('"', '\''),
            409 to (refused() + "{}"),
            409 to refused().replace('"', '\''),
        )) {
            val result = LorClient(settings) { Conn(it, status, body) }.assistantSubmission(request, endpoint)
            assertNull(result)
        }
    }

    @Test fun malformedAndUnavailableTransportNeverConfirms() {
        for (body in listOf("", "not JSON", "[]", "null", accepted().replace(observation, "1-0-4000-8000-1"))) {
            val result = runCatching { LorClient(settings) { Conn(it, 200, body) }.assistantSubmission(request, endpoint) }.getOrNull()
            assertNull(result)
        }
        assertThrows(java.io.IOException::class.java) {
            LorClient(settings) { throw java.io.IOException("offline") }.assistantSubmission(request, endpoint)
        }
        assertNull(LorClient(ServerSettings("https://other.example")) { error("Must not open a different server") }
            .assistantSubmission(request.copy(action = SubmissionAction.CHECK), endpoint))
        assertThrows(LorFailure::class.java) {
            LorClient(settings) { Conn(it, 302, accepted()) }.assistantSubmission(request, endpoint)
        }
    }
}
