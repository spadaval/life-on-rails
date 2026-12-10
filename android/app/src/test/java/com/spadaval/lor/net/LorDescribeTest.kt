package com.spadaval.lor.net

import com.spadaval.lor.agent.ServiceState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.IOException
import java.net.ConnectException
import java.net.HttpURLConnection
import java.net.NoRouteToHostException
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException

/** Where a failed call leaves LoR, and what a screen says about it (launcher polish 3.3, lor-r36x). */
class LorDescribeTest {
    private class Connection(url: URL, val reply: String, val status: Int, val location: String? = null) : HttpURLConnection(url) {
        override fun connect() {}
        override fun disconnect() {}
        override fun usingProxy() = false
        override fun getResponseCode() = status
        override fun getInputStream() = reply.byteInputStream()
        override fun getErrorStream() = reply.byteInputStream()
        override fun getHeaderField(name: String?) = if (name == "Location") location else null
    }

    private val local = ServerSettings("http://10.0.2.2:3857")

    private fun failure(settings: ServerSettings = local, status: Int = 200, reply: String = "{}", location: String? = null): Exception =
        runCatching { LorClient(settings) { Connection(it, reply, status, location) }.home("phone") }.exceptionOrNull() as Exception

    @Test
    fun noAnswerIsOffline() {
        listOf(UnknownHostException("buildbot"), ConnectException("refused"), NoRouteToHostException("x"), SocketTimeoutException("timeout"), IOException("reset")).forEach {
            assertEquals(ServiceState.Offline, LorClient.state(it))
            assertEquals("LoR didn't answer. Check your connection and try again.", LorClient.describe(it))
        }
    }

    @Test
    fun anAddressTheSettingsRefuseIsUnconfigured() {
        for (settings in listOf(ServerSettings(""), ServerSettings("not a url"), ServerSettings("http://public.example"), ServerSettings("https://public.example", "half"))) {
            val e = failure(settings)
            assertEquals(ServiceState.Unconfigured, LorClient.state(e))
        }
        // The settings' own complaint is words for a person, so a screen may show them.
        assertEquals("Use HTTPS for the LoR address.", LorClient.describe(failure(ServerSettings("http://public.example"))))
        // A redirect that isn't Cloudflare Access's means the address is wrong.
        assertEquals(ServiceState.Unconfigured, LorClient.state(failure(status = 302, location = "https://elsewhere.example/")))
    }

    @Test
    fun theAccessCheckRefusingIsAuthRequired() {
        for (e in listOf(
            failure(status = 401, reply = "Unauthorized"),
            failure(status = 403, reply = """{"error":{"message":"forbidden"}}"""),
            failure(status = 302, location = "https://team.cloudflareaccess.com/cdn-cgi/access/login"),
            failure(ServerSettings("https://lor.example", "client", "secret"), status = 302),
        )) {
            assertEquals(ServiceState.AuthRequired, LorClient.state(e))
            assertEquals("LoR didn't accept this phone. Check its access details in Settings.", LorClient.describe(e))
        }
    }

    @Test
    fun aServerFailureIsOfflineAndItsBodyNeverReachesTheScreen() {
        val e = failure(status = 500, reply = """{"error":{"message":"TypeError: cannot read properties of undefined"},"stack":"at device.ts:41"}""")
        assertEquals(ServiceState.Offline, LorClient.state(e))
        assertEquals("LoR didn't answer. Check your connection and try again.", LorClient.describe(e))
        assertNull((e as LorFailure).said)
        // A reply that isn't the JSON the client expects is the same: not answering, in plain words.
        val garbled = failure(status = 200, reply = "<html>gateway</html>")
        assertEquals(ServiceState.Offline, LorClient.state(garbled))
        for (words in listOf(LorClient.describe(e), LorClient.describe(garbled), LorClient.describe(IllegalStateException()))) {
            assertFalse(words, Regex("""\d{3}|[{}<>]|Exception|JSON""").containsMatchIn(words))
        }
    }

    @Test
    fun aRefusedWriteSaysWhatTheServerToldThePerson() {
        val e = failure(status = 409, reply = """{"error":{"message":"this task lives in Google Tasks: complete it there"}}""")
        assertEquals(ServiceState.Offline, LorClient.state(e))
        assertEquals("this task lives in Google Tasks: complete it there.", LorClient.describe(e))
    }
}
