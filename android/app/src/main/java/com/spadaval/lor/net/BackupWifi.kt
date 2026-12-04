package com.spadaval.lor.net

import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

interface BackupWifi {
    fun usable(): Boolean
    fun open(url: URL): HttpURLConnection
}

private fun BackupWifi.requireUsable() {
    if (!usable()) throw IOException("WhatsApp backup waiting for unmetered Wi-Fi")
}

private fun ByteArray.hex() = joinToString("") { "%02x".format(it) }

private fun signature(token: String, message: String): String = Mac.getInstance("HmacSHA256").run {
    init(SecretKeySpec(token.toByteArray(), "HmacSHA256"))
    doFinal(message.toByteArray()).hex()
}

internal fun uploadBackup(settings: ServerSettings, device: String, file: File, wifi: BackupWifi): JSONObject {
    val endpoint = settings.backupUrl()
    val token = settings.whatsappBackupToken
    val nonce = ByteArray(16).also { SecureRandom().nextBytes(it) }.hex()
    wifi.requireUsable()
    val probe = wifi.open(URL("$endpoint/health?nonce=$nonce"))
    try {
        probe.instanceFollowRedirects = false
        probe.useCaches = false
        probe.connectTimeout = 15_000
        probe.readTimeout = 15_000
        if (probe.responseCode != 200) throw IOException("Home backup server did not answer the challenge")
        val buffer = CharArray(1025)
        var count = 0
        probe.inputStream.bufferedReader().use { reader ->
            while (count < buffer.size) {
                val n = reader.read(buffer, count, buffer.size - count)
                if (n == -1) break
                count += n
            }
        }
        if (count == buffer.size) throw IOException("Invalid backup challenge response")
        val reply = JSONObject(String(buffer, 0, count))
        if (!reply.optBoolean("ok") || reply.optString("service") != "lor-lan-backup" ||
            !MessageDigest.isEqual(signature(token, nonce).toByteArray(), reply.optString("hmac").toByteArray())) {
            throw IOException("Could not verify the home backup server")
        }
    } finally {
        probe.disconnect()
    }

    wifi.requireUsable()
    val conn = wifi.open(URL("$endpoint?device=" + URLEncoder.encode(device, "UTF-8")))
    try {
        val length = file.length()
        val ts = (System.currentTimeMillis() / 1000).toString()
        conn.instanceFollowRedirects = false
        conn.requestMethod = "POST"
        conn.connectTimeout = 15_000
        conn.readTimeout = 600_000
        conn.doOutput = true
        conn.setFixedLengthStreamingMode(length)
        conn.setRequestProperty("Content-Type", "application/octet-stream")
        conn.setRequestProperty("X-Lor-Backup-Ts", ts)
        conn.setRequestProperty("X-Lor-Backup-Sig", signature(token, "$ts:$length"))
        wifi.requireUsable()
        file.inputStream().use { input ->
            conn.outputStream.use { output ->
                val buffer = ByteArray(1 shl 16)
                while (true) {
                    val count = input.read(buffer)
                    if (count == -1) break
                    wifi.requireUsable()
                    output.write(buffer, 0, count)
                }
            }
        }
        val code = conn.responseCode
        if (code !in 200..299) throw IOException("WhatsApp backup upload refused ($code)")
        return conn.inputStream.bufferedReader().use { JSONObject(it.readText()) }
    } finally {
        conn.disconnect()
    }
}
