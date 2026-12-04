package com.spadaval.lor.net

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/** The server's /device endpoints. Blocking: call from Dispatchers.IO. */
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

    fun timer(action: String, device: String, intentId: String? = null, title: String? = null): JSONObject {
        val body = JSONObject().put("action", action).put("device", device)
        if (intentId != null) body.put("intent_id", intentId)
        if (!title.isNullOrBlank()) body.put("title", title)
        return request("POST", "/device/timer", body)
    }

    /** A panel's write to a task ([TaskAction]), through the web's rules on the server; the task after it. A refusal throws with the server's message. */
    fun task(id: String, action: TaskAction, device: String): DeviceTask =
        DeviceTask.parse(request("POST", "/device/task", JSONObject().put("id", id).put("action", action.wire).put("device", device)))

    fun capture(kind: String, text: String, device: String) {
        request("POST", "/device/capture", JSONObject().put("kind", kind).put("text", text).put("device", device))
    }

    fun ingest(device: String, observations: List<String>): JSONObject {
        val array = JSONArray()
        for (o in observations) array.put(JSONObject(o))
        return request("POST", "/device/ingest", JSONObject().put("device", device).put("observations", array), readTimeoutMs = 120_000)
    }

    fun uploadWhatsappBackup(device: String, file: File, wifi: BackupWifi): JSONObject =
        uploadBackup(settings, device, file, wifi)

    private fun request(method: String, path: String, body: JSONObject? = null, readTimeoutMs: Int = 20_000): JSONObject {
        val conn = openDevice(settings.deviceUrl(path))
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
                conn.outputStream.use { it.write(body.toString().toByteArray()) }
            }
            val code = conn.responseCode
            if (code == HttpURLConnection.HTTP_MOVED_TEMP) {
                val access = settings.cfAccessClientId.isNotBlank() ||
                    conn.getHeaderField("Location").orEmpty().contains("/cdn-cgi/access/")
                throw IOException(if (access) "Cloudflare Access redirected the request. Check the Service Token credentials."
                    else "The LoR server redirected the request. Check its address.")
            }
            val text = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            if (code !in 200..299) throw IOException(refusal(code, text))
            return JSONObject(text)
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

        fun describe(e: Throwable): String = when (e) {
            is java.net.UnknownHostException, is java.net.ConnectException, is java.net.NoRouteToHostException,
            is java.net.SocketTimeoutException -> "LoR didn't answer. Check the connection and LoR address."
            else -> (e.message ?: e.javaClass.simpleName).let { if (it.endsWith(".") || it.endsWith("?")) it else "$it." }
        }
    }
}
