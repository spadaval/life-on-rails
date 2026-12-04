package com.spadaval.lor.tile

import android.app.PendingIntent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import com.spadaval.lor.MainActivity
import com.spadaval.lor.data.Prefs
import com.spadaval.lor.net.LorClient
import com.spadaval.lor.net.timerReply
import com.spadaval.lor.ui.AppTabs
import com.spadaval.lor.ui.TimerReply
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** A quick-settings tile: shows the current timer and opens its controls. */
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
        val intent = MainActivity.tabIntent(this, AppTabs.TIMER)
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
        val running = state?.running
        when {
            state == null -> {
                tile.state = Tile.STATE_UNAVAILABLE
                tile.subtitle = "Offline"
            }
            running != null -> {
                tile.state = Tile.STATE_ACTIVE
                tile.subtitle = (running.intent ?: running.title ?: "Running") +
                    if (running.pausedAtMs != null) " (paused)" else ""
            }
            else -> {
                tile.state = Tile.STATE_INACTIVE
                tile.subtitle = "Off"
            }
        }
        tile.updateTile()
    }
}
