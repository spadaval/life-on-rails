package com.spadaval.lor.quicksend

import android.app.Application
import com.spadaval.lor.BuildConfig
import com.spadaval.lor.data.Prefs
import com.spadaval.lor.net.ServerSettings
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class, manifest = Config.NONE)
class NoteIsolationTest {
    @Test fun isolatedIdentityStartsUnconfiguredAndOnlyAllowsNumericLoopbackWithoutCredentials() {
        assertTrue(BuildConfig.NOTE_REHEARSAL)
        assertEquals("com.spadaval.lor.noterehearsal", BuildConfig.APPLICATION_ID)
        assertEquals("", Prefs.DEFAULT_SERVER)
        assertEquals("", Prefs(RuntimeEnvironment.getApplication()).serverUrl)
        for (address in listOf("http://127.0.0.1:3857", "http://[::1]:3857")) assertNull(ServerSettings(address).problem())
        for (address in listOf("", "http://localhost:3857", "http://10.0.2.2:3857", "https://fictional.example", "http://192.168.1.1:3857", "http://127.0.0.1", "http://127.0.0.1:3857/path")) {
            assertNotNull(address, ServerSettings(address).problem())
        }
        assertNotNull(ServerSettings("http://127.0.0.1:3857", "id", "secret").problem())
        assertNotNull(ServerSettings("http://127.0.0.1:3857", whatsappBackupUrl = "http://127.0.0.1:3850").problem())
    }
}
