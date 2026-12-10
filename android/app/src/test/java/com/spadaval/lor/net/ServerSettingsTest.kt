package com.spadaval.lor.net

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** What Settings checks before it saves (lor-q5rj): the draft is refused in words, and nothing is written. */
class ServerSettingsTest {
    private val token = "0123456789abcdef0123456789abcdef"

    @Test
    fun aGoodDraftHasNoProblem() {
        assertNull(ServerSettings("https://lor.example.com").problem())
        assertNull(ServerSettings("https://lor.example.com", "id.access", "secret").problem())
        assertNull(ServerSettings("http://10.0.2.2:3857").problem())
        assertNull(ServerSettings("https://lor.example.com", whatsappBackupUrl = "http://192.168.1.10:3850", whatsappBackupToken = token).problem())
    }

    @Test
    fun anAddressThatIsNotOneIsRefused() {
        assertEquals("Enter an HTTP or HTTPS server address", ServerSettings("").problem())
        assertEquals("Enter an HTTP or HTTPS server address", ServerSettings("lor.example.com").problem())
        assertEquals("Enter an HTTP or HTTPS server address", ServerSettings("https://lor.example.com/app").problem())
        assertEquals("Use HTTPS for the LoR address", ServerSettings("http://lor.example.com").problem())
    }

    @Test
    fun halfAServiceTokenIsRefused() {
        assertEquals("Enter both Cloudflare Service Token fields", ServerSettings("https://lor.example.com", "id.access", "").problem())
    }

    /** The LAN backup is checked once either of its fields is filled, and left alone while both are empty. */
    @Test
    fun theBackupIsCheckedOnceItIsStarted() {
        assertEquals("WhatsApp backup LAN address is not configured", ServerSettings("https://lor.example.com", whatsappBackupToken = token).problem())
        assertEquals("Enter the LAN backup token (at least 32 characters)", ServerSettings("https://lor.example.com", whatsappBackupUrl = "http://192.168.1.10:3850").problem())
        assertEquals("Use a private IP address for WhatsApp backups", ServerSettings("https://lor.example.com", whatsappBackupUrl = "http://backup.example.com", whatsappBackupToken = token).problem())
        assertEquals("Use separate hosts for LoR and WhatsApp backups", ServerSettings("http://192.168.1.10:3857", whatsappBackupUrl = "http://192.168.1.10:3850", whatsappBackupToken = token).problem())
    }
}
