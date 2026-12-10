package com.spadaval.lor.ui

import android.service.quicksettings.Tile
import com.spadaval.lor.net.ServerSettings
import com.spadaval.lor.tile.timerTileState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Unit tests for Round 1 review fixes on lor-q5rj: offline tile state, per-page connection save, and Health Connect refusal threshold. */
class Round2FixesTest {
    @Test
    fun offlineTileStaysInactiveSoTappingOpensSheet() {
        assertEquals(Tile.STATE_INACTIVE to "Offline", timerTileState(null))
        assertEquals(Tile.STATE_INACTIVE to "Off", timerTileState(TimerReply("owner", running = null)))
        assertEquals(
            Tile.STATE_ACTIVE to "Deep work",
            timerTileState(TimerReply("owner", running = RunningTimer("Deep work", null, 0L, null))),
        )
        assertEquals(
            Tile.STATE_ACTIVE to "Deep work (paused)",
            timerTileState(TimerReply("owner", running = RunningTimer("Deep work", null, 0L, 100L))),
        )
    }

    @Test
    fun savingOneConnectionPageLeavesOtherPagesDraftUntouched() {
        val kept = ServerSettings(
            baseUrl = "https://spadaval.com",
            cfAccessClientId = "id-1",
            cfAccessClientSecret = "sec-1",
            whatsappBackupUrl = "",
            whatsappBackupToken = "",
        )
        val draftWithBrokenBackup = ConnectionDraft(
            server = "https://new.spadaval.com/",
            cfAccessClientId = "id-2",
            cfAccessClientSecret = "sec-2",
            whatsappBackupUrl = "http://192.168.1.145:3850",
            whatsappBackupToken = "short",
            device = "fold",
        )
        val savedLor = mergeConnectionSave(SettingsRoute.LOR, kept, draftWithBrokenBackup)
        assertNull(savedLor.problem())
        assertEquals("https://new.spadaval.com", savedLor.baseUrl)
        assertEquals("id-2", savedLor.cfAccessClientId)
        assertEquals("", savedLor.whatsappBackupUrl)
        assertEquals("", savedLor.whatsappBackupToken)

        val draftWithBrokenLor = draftWithBrokenBackup.copy(
            server = "http://example.com",
            whatsappBackupUrl = "http://192.168.1.145:3850/",
            whatsappBackupToken = "a".repeat(32),
        )
        val savedBackup = mergeConnectionSave(SettingsRoute.BACKUP, kept, draftWithBrokenLor)
        assertNull(savedBackup.problem())
        assertEquals("https://spadaval.com", savedBackup.baseUrl)
        assertEquals("http://192.168.1.145:3850", savedBackup.whatsappBackupUrl)
        assertEquals("a".repeat(32), savedBackup.whatsappBackupToken)
    }

    @Test
    fun healthConnectFirstRefusalStaysRetryableAndSecondBlocks() {
        assertEquals(1 to false, nextHealthBlock(0, allGranted = false))
        assertEquals(2 to true, nextHealthBlock(1, allGranted = false))
        assertEquals(0 to false, nextHealthBlock(1, allGranted = true))
        assertEquals(0 to false, nextHealthBlock(2, allGranted = true))
    }
}
