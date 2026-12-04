package com.spadaval.lor.ui

import android.Manifest
import android.app.NotificationManager
import android.app.StatusBarManager
import android.content.pm.PackageManager
import android.content.ComponentName
import android.content.Intent
import android.graphics.drawable.Icon
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.LifecycleResumeEffect
import com.spadaval.lor.home.LauncherSettings
import com.spadaval.lor.t3.PairScan
import com.spadaval.lor.t3.Pairing
import com.spadaval.lor.t3.T3Connection
import com.spadaval.lor.t3.T3Store
import com.spadaval.lor.BuildInfo
import com.spadaval.lor.R
import com.spadaval.lor.tile.AskTileService
import com.spadaval.lor.data.Prefs
import com.spadaval.lor.net.ServerSettings
import com.spadaval.lor.net.LorClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** The Settings tab: connection, notification and launcher preferences. */
@Composable
fun SettingsScreen() {
    val context = LocalContext.current
    val prefs = remember { Prefs(context) }
    val scope = rememberCoroutineScope()
    val saved = remember { prefs.serverSettings }
    var server by remember { mutableStateOf(saved.baseUrl) }
    var cfAccessClientId by remember { mutableStateOf(saved.cfAccessClientId) }
    var cfAccessClientSecret by remember { mutableStateOf(saved.cfAccessClientSecret) }
    var whatsappBackupUrl by remember { mutableStateOf(saved.whatsappBackupUrl) }
    var whatsappBackupToken by remember { mutableStateOf(saved.whatsappBackupToken) }
    fun settings() = ServerSettings(server.trim().trimEnd('/'), cfAccessClientId.trim(), cfAccessClientSecret.trim(),
        whatsappBackupUrl.trim().trimEnd('/'), whatsappBackupToken.trim())
    var device by remember { mutableStateOf(prefs.deviceName) }
    var result by remember { mutableStateOf<String?>(null) }
    val store = remember { T3Store(context) }
    val connection = remember { T3Connection.get(context) }
    var address by remember { mutableStateOf(store.lastServer) }
    var token by remember { mutableStateOf("") }
    var paired by remember { mutableStateOf(store.session != null) }
    var pairing by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    fun pair(host: String, credential: String) {
        if (pairing) return
        pairing = true
        scope.launch {
            val attempt = withContext(Dispatchers.IO) { runCatching { connection.pair(Pairing.parse(host, credential)) } }
            attempt.onSuccess { address = store.lastServer; token = ""; paired = true; message = "Paired with $address." }
                .onFailure { message = T3Connection.describe(it) }
            pairing = false
        }
    }
    val live = rememberLiveUpdates()
    LauncherSettings {
        SettingsTab(
            SettingsUi(server, device, result, canAddTile = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU, live.ui, BuildInfo.VERSION,
                cfAccessClientId, cfAccessClientSecret, whatsappBackupUrl, whatsappBackupToken),
            SettingsActions(
                server = { server = it },
                device = { device = it },
                cfAccessClientId = { cfAccessClientId = it },
                cfAccessClientSecret = { cfAccessClientSecret = it },
                whatsappBackupUrl = { whatsappBackupUrl = it },
                whatsappBackupToken = { whatsappBackupToken = it },
                save = {
                    prefs.serverSettings = settings()
                    prefs.deviceName = device
                    server = prefs.serverUrl
                    device = prefs.deviceName
                    result = "Saved."
                },
                test = {
                    scope.launch {
                        result = "Checking…"
                        result = withContext(Dispatchers.IO) {
                            runCatching { LorClient(settings()).state(device) }
                                .fold({ "Connected. LoR sees you as ${it.optString("login")}." }, { "Cannot connect: ${it.message}" })
                        }
                    }
                },
                addTile = {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) context.getSystemService(StatusBarManager::class.java).requestAddTileService(
                        ComponentName(context, AskTileService::class.java),
                        context.getString(R.string.ask_tile_label),
                        Icon.createWithResource(context, R.drawable.ic_tile_ask),
                        context.mainExecutor,
                    ) {}
                },
                chooseAssistant = { runCatching { context.startActivity(Intent(Settings.ACTION_VOICE_INPUT_SETTINGS)) } },
                allowNotifications = live.allow,
                turnOnLiveUpdates = {
                    if (Build.VERSION.SDK_INT >= 36) runCatching {
                        context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_PROMOTION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
                    }
                },
            ),
        ) {
            T3PairingFields(address, token, paired, pairing, message,
                addressChanged = { address = it }, tokenChanged = { token = it },
                pair = { pair(address, token) },
                scan = { PairScan.scan(context, { link, target -> pair(target.httpBase, link) }, { message = it }) },
                forget = { connection.forget(); paired = false; token = ""; message = "T3 pairing forgotten." },
            )
        }
    }
}

private class LiveUpdatesAccess(val ui: LiveUpdatesUi, val allow: () -> Unit)

/** Whether running T3 turns can show as Live Updates, read again on each resume, and the ask for notifications. */
@Composable
private fun rememberLiveUpdates(): LiveUpdatesAccess {
    val context = LocalContext.current
    val manager = remember { context.getSystemService(NotificationManager::class.java) }
    fun allowed() = context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
    fun promoted() = Build.VERSION.SDK_INT < 36 || manager.canPostPromotedNotifications()
    var notify by remember { mutableStateOf(allowed()) }
    var promote by remember { mutableStateOf(promoted()) }
    // Both can change in the system's settings while this screen is away.
    LifecycleResumeEffect(Unit) {
        notify = allowed()
        promote = promoted()
        onPauseOrDispose {}
    }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { notify = it }
    return LiveUpdatesAccess(LiveUpdatesUi(notify, promote)) { ask.launch(Manifest.permission.POST_NOTIFICATIONS) }
}
