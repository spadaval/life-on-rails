package com.spadaval.lor.tile

import android.app.PendingIntent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import com.spadaval.lor.data.Prefs
import com.spadaval.lor.net.LorClient
import com.spadaval.lor.net.timerReply
import com.spadaval.lor.ui.TimerReply
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** A quick-settings tile: shows the current timer and opens its sheet ([TimerSheetActivity]) over whatever is on screen. */
class TimerTileService : TileService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    override fun onStartListening() {
        val prefs = Prefs(this)
        scope.launch {
            val reply = withContext(Dispatchers.IO) {
                runCatching { timerReply(LorClient(prefs.serverSettings).state(prefs.deviceName)) }.getOrNull()
            }
            render(reply)
        }
    }

    override fun onClick() {
        val intent = TimerSheetActivity.intent(this)
        unlockAndRun {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startActivityAndCollapse(PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            } else {
                @Suppress("DEPRECATION")
                startActivityAndCollapse(intent)
            }
        }
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    private fun render(state: TimerReply?) {
        val tile = qsTile ?: return
        val (tileState, subtitle) = timerTileState(state)
        tile.state = tileState
        tile.subtitle = subtitle
        tile.updateTile()
    }
}

/** Tile state and subtitle for [state]. Offline stays [Tile.STATE_INACTIVE] (never UNAVAILABLE) so tapping still opens the sheet with Retry. */
internal fun timerTileState(state: TimerReply?): Pair<Int, String> {
    val running = state?.running
    return when {
        state == null -> Tile.STATE_INACTIVE to "Offline"
        running != null -> Tile.STATE_ACTIVE to (running.name + if (running.pausedAtMs != null) " (paused)" else "")
        else -> Tile.STATE_INACTIVE to "Off"
    }
}
