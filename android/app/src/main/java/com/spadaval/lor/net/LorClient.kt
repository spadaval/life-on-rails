package com.spadaval.lor.net

import com.spadaval.lor.agent.ServiceState
import com.spadaval.lor.lor.AssistantAction
import com.spadaval.lor.lor.LorAssistant
import com.spadaval.lor.lor.SubmissionRequest
import com.spadaval.lor.lor.SubmissionResult
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/**
 * A call to LoR that didn't work, with where that leaves LoR ([state]) and, when there are words
 * fit to show ([said]), what they are: the settings' own complaint about the address, or the
 * server's message refusing a write. The exception's message is for the log, never the screen.
 */
class LorFailure(val state: ServiceState, message: String, val said: String? = null) : IOException(message)

/**
 * The server's /device endpoints. Blocking: call from Dispatchers.IO. A call that fails throws a
 * [LorFailure] when the client can tell why; [state] puts any failure into one of the three ways LoR
 * can be down, and [describe] into plain words.
 */
class LorClient(private val settings: ServerSettings, private val openDevice: (URL) -> HttpURLConnection = {
    it.openConnection() as HttpURLConnection
}) {

    fun state(device: String): JSONObject = request("GET", "/device/state?device=${URLEncoder.encode(device, "UTF-8")}")

    /** What the agent page shows from LoR ([DeviceHome]). */
    fun home(device: String): DeviceHome = DeviceHome.parse(request("GET", "/device/home?device=${URLEncoder.encode(device, "UTF-8")}"))

    /** The open tasks and those done today, for the `lor` panel ([DeviceTasks]). */
    fun tasks(): DeviceTasks = DeviceTasks.parse(request("GET", "/device/tasks"))

    /** Who to be in touch with, for the `lor` panel's People ([DevicePeople]). */
    fun people(): DevicePeople = DevicePeople.parse(request("GET", "/device/people"))

    /** `GET /device/assistant`: prioritized work queue and two-way assistant inbox. */
    fun assistant(): LorAssistant = LorAssistant.parse(request("GET", "/device/assistant").toString())

    /** `POST /device/assistant`: work queue decision or inbox send/read. Throws [LorFailure] on refusal. */
    fun assistantAction(action: AssistantAction) {
        val reply = request("POST", "/device/assistant", JSONObject(action.toJson()))
        if (!reply.optBoolean("ok", true)) {
            val message = runCatching { reply.getJSONObject("error").getString("message") }
                .getOrNull()?.takeIf { it.isNotBlank() } ?: "Assistant action was refused"
            throw LorFailure(ServiceState.Offline, message, said = message)
        }
    }

    /** Use the same address checks and setup guidance before the first tap and on the wire. */
    fun assistantEndpoint(): String = deviceAddress("/device/assistant").toExternalForm()

    /** Parse versioned receipts even on 409; a status code alone never authorizes another send. */
    fun assistantSubmission(operation: SubmissionRequest, expectedEndpoint: String): SubmissionResult? {
        // Pending state retains only the destination URL. Use current credentials only for that URL.
        if (assistantEndpoint() != expectedEndpoint) return null
        val (status, text) = exchange("POST", "/device/assistant", operation.toJson(), submissionReply = true)
        // JSONObject tolerates trailing bytes. Only one complete response with
        // the expected status can confirm a send or release a pending draft.
        val result = SubmissionResult.parse(text, operation.submission.id, operation.action) ?: return null
        val expected = when (result) {
            is SubmissionResult.Accepted -> 200
            is SubmissionResult.Uncertain -> 202
            is SubmissionResult.Conflict, is SubmissionResult.Refused -> 409
        }
        return result.takeIf { status == expected }
    }

    /** Log a habit today, or on [date]; with [remove], take back that day's latest log. */
    fun habit(id: String, date: String? = null, remove: Boolean = false) {
        val body = JSONObject().put("id", id)
        if (date != null) body.put("date", date)
        if (remove) body.put("remove", true)
        request("POST", "/device/habit", body)
    }

    fun timer(action: String, device: String, intentId: String? = null, title: String? = null): JSONObject {
        val body = JSONObject().put("action", action).put("device", device)
        if (intentId != null) body.put("intent_id", intentId)
        if (!title.isNullOrBlank()) body.put("title", title)
        return request("POST", "/device/timer", body)
    }

    /** A panel's write to a task ([TaskAction]), through the web's rules on the server; the task after it. A refusal throws with the server's message. */
    fun task(id: String, action: TaskAction, device: String): DeviceTask =
        DeviceTask.parse(request("POST", "/device/task", JSONObject().put("id", id).put("action", action.wire).put("device", device)))

    /** A task, note or question for the agent; a task can carry its due date ("2026-12-18") and what it counts toward. */
    fun capture(kind: String, text: String, device: String, due: String? = null, parentId: String? = null, agent: Boolean = false, waitingOnId: String? = null) {
        val body = JSONObject().put("kind", kind).put("text", text).put("device", device)
        if (due != null) body.put("due", due)
        if (parentId != null) body.put("parent_id", parentId)
        if (agent) body.put("assignee", "agent")
        if (waitingOnId != null) body.put("waiting_on_id", waitingOnId)
        request("POST", "/device/capture", body)
    }

    /** `GET /device/search`: what LoR finds for the launcher's search, with what each can do (lor-uh4l). */
    fun search(query: String): JSONObject = request("GET", "/device/search?q=${URLEncoder.encode(query, "UTF-8")}", readTimeoutMs = 8_000)

    fun ingest(device: String, observations: List<String>): JSONObject {
        val array = JSONArray()
        for (o in observations) array.put(JSONObject(o))
        return request("POST", "/device/ingest", JSONObject().put("device", device).put("observations", array), readTimeoutMs = 120_000)
    }

    fun uploadWhatsappBackup(device: String, file: File, wifi: BackupWifi): JSONObject =
        uploadBackup(settings, device, file, wifi)

    private fun request(method: String, path: String, body: JSONObject? = null, readTimeoutMs: Int = 20_000): JSONObject =
        JSONObject(exchange(method, path, body?.toString(), readTimeoutMs).second)

    private fun deviceAddress(path: String): URL = try {
        settings.deviceUrl(path)
    } catch (e: IllegalArgumentException) {
        // The settings refuse the address or the token fields: nothing to reach LoR with.
        throw LorFailure(ServiceState.Unconfigured, e.message ?: "bad LoR address", said = e.message)
    }

    private fun exchange(
        method: String, path: String, body: String?, readTimeoutMs: Int = 20_000, submissionReply: Boolean = false,
    ): Pair<Int, String> {
        val conn = openDevice(deviceAddress(path))
        try {
            conn.instanceFollowRedirects = false
            if (settings.cfAccessClientId.isNotEmpty()) {
                conn.setRequestProperty("CF-Access-Client-Id", settings.cfAccessClientId)
                conn.setRequestProperty("CF-Access-Client-Secret", settings.cfAccessClientSecret)
            }
            conn.requestMethod = method
            conn.connectTimeout = 15_000
            conn.readTimeout = readTimeoutMs
            conn.setRequestProperty("accept", "application/json")
            if (body != null) {
                conn.doOutput = true
                conn.setRequestProperty("content-type", "application/json")
                conn.outputStream.use { it.write(body.toByteArray()) }
            }
            val code = conn.responseCode
            if (code == HttpURLConnection.HTTP_MOVED_TEMP) {
                val access = settings.cfAccessClientId.isNotBlank() ||
                    conn.getHeaderField("Location").orEmpty().contains("/cdn-cgi/access/")
                if (access) throw LorFailure(ServiceState.AuthRequired, "Cloudflare Access redirected the request. Check the Service Token credentials.")
                throw LorFailure(ServiceState.Unconfigured, "The LoR server redirected the request. Check its address.")
            }
            val text = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            if (code !in 200..299 && !(submissionReply && code == 409)) throw failure(code, text)
            return code to text
        } finally {
            conn.disconnect()
        }
    }

    companion object {
        /** A reply that refused, as the exception's message: its code and the server's own message (`{"error": {"message": …}}`) when it sent one. */
        fun refusal(code: Int, text: String): String {
            val message = runCatching { JSONObject(text).getJSONObject("error").getString("message") }.getOrNull()
                ?: if (code in setOf(401, 403)) "check the LoR address and access credentials" else text.take(200)
            return "$code: $message"
        }

        /** The server's own message in a refusing reply (`{"error": {"message": …}}`), when it sent one. */
        private fun serverMessage(text: String): String? =
            runCatching { JSONObject(text).getJSONObject("error").getString("message") }.getOrNull()?.takeIf { it.isNotBlank() }

        /**
         * A reply that refused, as a [LorFailure]: 401 and 403 are the access check
         * ([ServiceState.AuthRequired]); anything else leaves LoR [ServiceState.Offline] for this
         * call. A 4xx's own message is the server telling the person why (a task that is done in
         * Google Tasks), so it is [LorFailure.said]; a 5xx's body is machinery and stays in the log.
         */
        fun failure(code: Int, text: String): LorFailure = when {
            code == 401 || code == 403 -> LorFailure(ServiceState.AuthRequired, refusal(code, text))
            else -> LorFailure(ServiceState.Offline, refusal(code, text), said = serverMessage(text).takeIf { code in 400..499 })
        }

        /** Where a failed call leaves LoR: what a [LorFailure] says, else not answering (the network's exceptions, a reply that doesn't parse). */
        fun state(e: Throwable): ServiceState = (e as? LorFailure)?.state ?: ServiceState.Offline

        /**
         * A failed call in plain words, for a row, a card or a toast: what the settings or the
         * server said to the person when they did ([LorFailure.said]), else one sentence for the
         * [state]. Never a status code, a reply's body or an exception's name.
         */
        fun describe(e: Throwable): String {
            (e as? LorFailure)?.said?.let { return if (it.endsWith(".") || it.endsWith("?")) it else "$it." }
            return when (state(e)) {
                ServiceState.Unconfigured -> "LoR isn't set up. Check its address in Settings."
                ServiceState.AuthRequired -> "LoR didn't accept this phone. Check its access details in Settings."
                else -> "LoR didn't answer. Check your connection and try again."
            }
        }
    }
}
