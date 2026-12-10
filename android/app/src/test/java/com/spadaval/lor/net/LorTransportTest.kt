package com.spadaval.lor.net

import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class LorTransportTest {
    @get:Rule val tmp = TemporaryFolder()
    private val backup = "http://192.168.1.12:3850"
    private val key = "a".repeat(32)
    private fun settings(base: String = "https://lor.example", lan: String = backup) =
        ServerSettings(base, "client", "secret", lan, key)

    private class Connection(url: URL, val reply: String = "{}", val status: Int = 200) : HttpURLConnection(url) {
        val body = ByteArrayOutputStream()
        val length get() = fixedContentLengthLong
        override fun connect() {}
        override fun disconnect() {}
        override fun usingProxy() = false
        override fun getResponseCode() = status
        override fun getInputStream() = reply.byteInputStream()
        override fun getOutputStream() = body
    }

    @Test fun credentialsOnlyReachTheConfiguredHttpsOrigin() {
        lateinit var conn: Connection
        LorClient(settings()) { url -> Connection(url).also { conn = it } }.state("phone")
        assertEquals("https://lor.example/device/state?device=phone", conn.url.toString())
        assertEquals("client", conn.getRequestProperty("CF-Access-Client-Id"))
        assertEquals("secret", conn.getRequestProperty("CF-Access-Client-Secret"))
        assertFalse(conn.instanceFollowRedirects)

        listOf(settings("http://lor.example"), settings("http://10.0.2.2"), settings(backup.replace("http:", "https:")),
            ServerSettings("http://public.example"), ServerSettings("https://public.example", "incomplete")).forEach {
            // The settings refuse the address before anything is opened: LoR is unconfigured (lor-r36x).
            val refused = assertThrows(LorFailure::class.java) {
                LorClient(it) { error("opened a refused URL") }.state("phone")
            }
            assertEquals(com.spadaval.lor.agent.ServiceState.Unconfigured, refused.state)
        }
        LorClient(ServerSettings("http://10.0.2.2:3857")) { url -> Connection(url).also { conn = it } }.state("phone")
        assertNull(conn.getRequestProperty("CF-Access-Client-Id"))
        assertNull(conn.getRequestProperty("CF-Access-Client-Secret"))
    }

    @Test fun pairingFailuresIdentifyTheSettingToChange() {
        val missing = assertThrows(IllegalArgumentException::class.java) { settings(lan = "").backupUrl() }
        assertEquals("WhatsApp backup LAN address is not configured", missing.message)
        val redirect = assertThrows(IOException::class.java) {
            LorClient(settings()) { Connection(it, status = 302) }.state("phone")
        }
        assertEquals("Cloudflare Access redirected the request. Check the Service Token credentials.", redirect.message)
        assertEquals(com.spadaval.lor.agent.ServiceState.AuthRequired, LorClient.state(redirect))
    }

    private fun hmac(message: String) = Mac.getInstance("HmacSHA256").run {
        init(SecretKeySpec(key.toByteArray(), "HmacSHA256"))
        doFinal(message.toByteArray()).joinToString("") { "%02x".format(it) }
    }

    private inner class Wifi : BackupWifi {
        val requests = mutableListOf<Connection>()
        var eligible = true
        var afterProbe = true
        var afterPostOpen = true
        var proof: (String) -> String = ::hmac
        var probeStatus = 200
        override fun usable() = eligible
        override fun open(url: URL): HttpURLConnection {
            val conn = if (url.path.endsWith("/health")) {
                val nonce = url.query.substringAfter("nonce=")
                assertTrue(nonce.matches(Regex("[0-9a-f]{32}")))
                eligible = afterProbe
                Connection(url, JSONObject().put("ok", true).put("service", "lor-lan-backup").put("hmac", proof(nonce)).toString(), probeStatus)
            } else {
                eligible = afterPostOpen
                Connection(url)
            }
            requests.add(conn)
            return conn
        }
    }

    private fun send(wifi: Wifi, config: ServerSettings = settings(), file: File = tmp.newFile()) =
        LorClient(config) { error("backup used the default network") }.uploadWhatsappBackup("phone", file, wifi)

    @Test fun verifiedUploadSignsEpochSecondsAndTheExactBodyLength() {
        val file = tmp.newFile().apply { writeText("encrypted backup") }
        val wifi = Wifi()
        send(wifi, file = file)
        val (probe, post) = wifi.requests
        assertEquals("GET", probe.requestMethod)
        assertEquals("/device/whatsapp-backup/health", probe.url.path)
        assertEquals("POST", post.requestMethod)
        assertEquals("$backup/device/whatsapp-backup?device=phone", post.url.toString())
        assertArrayEquals(file.readBytes(), post.body.toByteArray())
        assertEquals(file.length(), post.length)
        val ts = post.getRequestProperty("X-Lor-Backup-Ts")
        assertTrue(kotlin.math.abs(System.currentTimeMillis() / 1000 - ts.toLong()) <= 5)
        assertEquals(hmac("$ts:${file.length()}"), post.getRequestProperty("X-Lor-Backup-Sig"))
        for (request in wifi.requests) {
            assertFalse(request.instanceFollowRedirects)
            assertNull(request.getRequestProperty("Authorization"))
            assertNull(request.getRequestProperty("CF-Access-Client-Secret"))
            assertNull(request.getRequestProperty("CF-Access-Client-Id"))
            assertFalse(request.requestProperties.values.flatten().contains(key))
        }
    }

    @Test fun failedChallengeOrIneligibleNetworkSendsNoBackupBytes() {
        val file = tmp.newFile().apply { writeText("encrypted backup") }
        for ((wifi, expectedCount) in listOf(
            Wifi().apply { proof = { "incorrect" } } to 1,
            Wifi().apply { probeStatus = 302 } to 1,
            Wifi().apply { eligible = false } to 0,
            Wifi().apply { afterProbe = false } to 1,
            Wifi().apply { afterPostOpen = false } to 2,
        )) {
            assertThrows(IOException::class.java) { send(wifi, file = file) }
            assertEquals(expectedCount, wifi.requests.size)
            assertTrue(wifi.requests.all { it.body.size() == 0 && it.getRequestProperty("Authorization") == null })
        }
    }

    @Test fun refusesPublicAmbiguousOrSharedBackupHostsBeforeTheProbe() {
        val wifi = Wifi()
        for (host in listOf("example.org", "8.8.8.8", "127.0.0.1", "100.64.0.1", "172.32.0.1",
                "[::1]", "user@192.168.1.1", "010.0.0.1", "10.0.2.2")) {
            assertThrows(Exception::class.java) { send(wifi, settings("https://10.0.2.2", "http://$host:3850")) }
        }
        assertTrue(wifi.requests.isEmpty())
        for (host in listOf("10.1.2.3", "172.31.255.255", "192.168.9.1", "169.254.1.2", "[fe80::1]")) {
            assertEquals(host, settings(lan = "http://$host").backupUrl().host)
        }
    }
}
