package com.spadaval.lor.ui

import android.app.StatusBarManager
import android.content.ComponentName
import android.content.Intent
import android.graphics.drawable.Icon
import android.os.Build
import android.provider.Settings
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import com.spadaval.lor.BuildInfo
import com.spadaval.lor.LorApp
import com.spadaval.lor.R
import com.spadaval.lor.agent.ServiceState
import com.spadaval.lor.agent.link
import com.spadaval.lor.data.Prefs
import com.spadaval.lor.home.HomePage
import com.spadaval.lor.home.HomeSettings
import com.spadaval.lor.home.LauncherSettings
import com.spadaval.lor.home.LorReach
import com.spadaval.lor.home.SettingsEdit
import com.spadaval.lor.isHome
import com.spadaval.lor.net.LorClient
import com.spadaval.lor.net.ServerSettings
import com.spadaval.lor.rememberAskForHome
import com.spadaval.lor.t3.PairScan
import com.spadaval.lor.t3.Pairing
import com.spadaval.lor.t3.T3Connection
import com.spadaval.lor.t3.T3Store
import com.spadaval.lor.tile.AskTileService
import com.spadaval.lor.tile.TimerTileService
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * The LoR app: Settings and nothing else (lor-q5rj). It opens on [start] (the index, or the page an
 * intent names) and holds what its pages draw; their drawing is homecore's (`AppShell.kt`,
 * `ConnectionPages.kt`, `SensorsTab.kt`, `HomeSettings.kt`).
 *
 * What is typed is kept with `rememberSaveable`, on top of the activity riding out a fold or a
 * rotation without being rebuilt (`configChanges`), so a half-typed address or token survives
 * both, and a trip to another page. Save checks the draft first ([ServerSettings.problem]) and
 * writes nothing when it is wrong; when it is right, the process's reader starts over on the new
 * server at once ([com.spadaval.lor.net.LorReads.settingsChanged]), so My Day and Home's blocks
 * show it without waiting out their minute.
 *
 * While it is on screen it holds LoR's reader and the T3 connection, as Home does, so the index's
 * status lines are what the phone finds now, not what it found last.
 */
@Composable
fun SettingsApp(start: SettingsRoute) {
    val context = LocalContext.current
    val app = context.applicationContext as LorApp
    val prefs = remember { Prefs(context) }
    val scope = rememberCoroutineScope()
    var route by rememberSaveable { mutableStateOf(start) }

    // ---- LoR, Cloudflare Access and the LAN backup: one draft ----
    val saved = remember { prefs.serverSettings }
    var server by rememberSaveable { mutableStateOf(saved.baseUrl) }
    var cfId by rememberSaveable { mutableStateOf(saved.cfAccessClientId) }
    var cfSecret by rememberSaveable { mutableStateOf(saved.cfAccessClientSecret) }
    var backupUrl by rememberSaveable { mutableStateOf(saved.whatsappBackupUrl) }
    var backupToken by rememberSaveable { mutableStateOf(saved.whatsappBackupToken) }
    var device by rememberSaveable { mutableStateOf(prefs.deviceName) }
    var lorProblem by rememberSaveable { mutableStateOf<String?>(null) }
    var lorResult by rememberSaveable { mutableStateOf<String?>(null) }
    var backupProblem by rememberSaveable { mutableStateOf<String?>(null) }
    var backupResult by rememberSaveable { mutableStateOf<String?>(null) }
    /** What is saved, read again after each Save: the index speaks of this, never of the draft. */
    var kept by remember { mutableStateOf(prefs.serverSettings) }
    val draft = ConnectionDraft(server, cfId, cfSecret, backupUrl, backupToken, device)
    val dirty = when (route) {
        SettingsRoute.BACKUP -> backupUrl.trim().trimEnd('/') != kept.whatsappBackupUrl || backupToken.trim() != kept.whatsappBackupToken
        else -> server.trim().trimEnd('/') != kept.baseUrl || cfId.trim() != kept.cfAccessClientId ||
            cfSecret.trim() != kept.cfAccessClientSecret || device != prefs.deviceName
    }
    val activeProblem = if (route == SettingsRoute.BACKUP) backupProblem else lorProblem
    val activeResult = if (route == SettingsRoute.BACKUP) backupResult else lorResult
    val connection = ConnectionUi(draft, activeProblem, activeResult, dirty)
    val connectionOn = ConnectionActions(
        change = {
            server = it.server; cfId = it.cfAccessClientId; cfSecret = it.cfAccessClientSecret
            backupUrl = it.whatsappBackupUrl; backupToken = it.whatsappBackupToken; device = it.device
            // What Save or the test said was about the draft as it was.
            if (route == SettingsRoute.BACKUP) {
                backupProblem = null; backupResult = null
            } else {
                lorProblem = null; lorResult = null
            }
        },
        save = {
            val savingRoute = route
            val next = mergeConnectionSave(savingRoute, kept, draft)
            val why = next.problem() ?: if (savingRoute != SettingsRoute.BACKUP && device.isBlank()) "Enter this phone's name" else null
            if (savingRoute == SettingsRoute.BACKUP) backupProblem = why else lorProblem = why
            if (why == null) {
                prefs.serverSettings = next
                if (savingRoute != SettingsRoute.BACKUP) {
                    prefs.deviceName = device
                    server = prefs.serverUrl
                    device = prefs.deviceName
                } else {
                    backupUrl = prefs.serverSettings.whatsappBackupUrl
                    backupToken = prefs.serverSettings.whatsappBackupToken
                }
                kept = prefs.serverSettings
                if (savingRoute == SettingsRoute.BACKUP) backupResult = "Saved." else lorResult = "Saved."
                app.reads.settingsChanged()
            } else {
                if (savingRoute == SettingsRoute.BACKUP) backupResult = null else lorResult = null
            }
        },
        test = {
            val next = mergeConnectionSave(SettingsRoute.LOR, kept, draft)
            val why = next.problem()
            lorProblem = why
            if (why == null) scope.launch {
                lorResult = "Checking…"
                lorResult = withContext(Dispatchers.IO) {
                    runCatching { LorClient(next).state(device) }
                        .fold({ "Connected. LoR sees you as ${it.optString("login")}." }, { "Cannot connect: ${LorClient.describe(it)}" })
                }
            }
        },
    )

    // ---- LoR as the phone finds it now ----
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(lifecycle) { lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) { app.reads.hold() } }
    val reach = when (app.reads.state) {
        null -> LorReach.Checking
        ServiceState.Ready -> LorReach.Reached
        else -> LorReach.Failed(app.reads.error ?: "")
    }

    // ---- T3 ----
    val store = remember { T3Store(context) }
    val connection3 = remember { T3Connection.get(context.applicationContext) }
    val status by connection3.status.collectAsState()
    var address by rememberSaveable { mutableStateOf(store.lastServer) }
    var token by rememberSaveable { mutableStateOf("") }
    var pairing by remember { mutableStateOf(false) }
    var message by rememberSaveable { mutableStateOf<String?>(null) }
    val paired = status !is T3Connection.Status.NotPaired
    fun pair(host: String, credential: String) {
        if (pairing) return
        pairing = true
        scope.launch {
            val attempt = withContext(Dispatchers.IO) { runCatching { connection3.pair(Pairing.parse(host, credential)) } }
            attempt.onSuccess { address = store.lastServer; token = ""; message = "Paired with ${SettingsStatus.host(address)}." }
                .onFailure { message = T3Connection.describe(it) }
            pairing = false
        }
    }
    val t3Line = SettingsStatus.t3(status.link(), store.lastServer)

    // ---- The home role ----
    var home by remember { mutableStateOf(isHome(context)) }
    LifecycleResumeEffect(Unit) {
        home = isHome(context)
        onPauseOrDispose {}
    }
    val askForHome = rememberAskForHome { home = isHome(context) }

    val sensors = rememberSensors()
    val canAddTile = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
    fun addTile(service: Class<*>, label: Int, icon: Int) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) context.getSystemService(StatusBarManager::class.java).requestAddTileService(
            ComponentName(context, service), context.getString(label), Icon.createWithResource(context, icon), context.mainExecutor,
        ) {}
    }

    LauncherSettings { launcher, launcherOn ->
        val file = launcher.file
        SettingsShell(route, back = if (route == SettingsRoute.INDEX) null else { { route = SettingsRoute.INDEX } }) {
            when (route) {
                SettingsRoute.INDEX -> SettingsIndex(
                    SettingsIndexUi(
                        lor = SettingsStatus.lor(kept.baseUrl, kept.cfAccessClientId.isNotEmpty(), reach),
                        t3 = t3Line,
                        backup = SettingsStatus.backup(kept.whatsappBackupUrl, kept.whatsappBackupToken.isNotEmpty()),
                        sensors = SettingsStatus.sensors(sensors.ui.states),
                        homeLayout = SettingsStatus.homeLayout(file?.look, launcher.wide),
                        myDay = SettingsStatus.myDay(file?.myDay),
                        drawer = SettingsStatus.drawer(file?.tabs?.size ?: 0, file?.autoTabs == true),
                        icons = SettingsStatus.icons(file?.look?.iconPack?.let { pkg -> launcher.packs?.firstOrNull { it.pkg == pkg }?.label ?: pkg }, file?.look?.themedIcons == true),
                        locked = file?.locked,
                        isHome = home,
                        version = BuildInfo.VERSION,
                        attention = SettingsStatus.attention(kept.baseUrl, reach, status.link(), sensors.ui.states),
                    ),
                    SettingsIndexActions(
                        open = { route = it },
                        lock = { on -> launcherOn.edit(if (on) "Home is locked." else "Home is unlocked.", SettingsEdit.Lock(on)) },
                        makeHome = askForHome,
                        homeApps = { runCatching { context.startActivity(Intent(Settings.ACTION_HOME_SETTINGS)) } },
                    ),
                )
                SettingsRoute.LOR -> LorServerPage(connection, connectionOn)
                SettingsRoute.BACKUP -> BackupPage(connection, connectionOn)
                SettingsRoute.T3 -> T3Page(
                    T3PairUi(address, token, paired, pairing, message, t3Line),
                    T3PairActions(
                        address = { address = it },
                        token = { token = it },
                        pair = { pair(address, token) },
                        scan = { PairScan.scan(context, { link, target -> pair(target.httpBase, link) }, { message = it }) },
                        forget = { connection3.forget(); token = ""; message = "T3 pairing forgotten." },
                    ),
                )
                SettingsRoute.SENSORS -> SensorsTab(sensors.ui, sensors.on)
                SettingsRoute.HOME_LAYOUT -> HomeSettings(launcher, launcherOn, HomePage.LAYOUT)
                SettingsRoute.DRAWER -> HomeSettings(launcher, launcherOn, HomePage.DRAWER)
                SettingsRoute.ICONS -> HomeSettings(launcher, launcherOn, HomePage.ICONS)
                SettingsRoute.MY_DAY -> HomeSettings(launcher, launcherOn, HomePage.MY_DAY)
                SettingsRoute.CAPTURE -> CapturePage(
                    canAddTile,
                    CaptureActions(
                        addAskTile = { addTile(AskTileService::class.java, R.string.ask_tile_label, R.drawable.ic_tile_ask) },
                        addTimerTile = { addTile(TimerTileService::class.java, R.string.tile_label, R.drawable.ic_tile_timer) },
                        chooseAssistant = { runCatching { context.startActivity(Intent(Settings.ACTION_VOICE_INPUT_SETTINGS)) } },
                    ),
                )
                SettingsRoute.ABOUT -> AboutPage(BuildInfo.VERSION)
            }
        }
    }
}

/** Merges only the fields belonging to [route] into the persisted [kept] settings, leaving the other connection page's draft pending. */
internal fun mergeConnectionSave(route: SettingsRoute, kept: ServerSettings, draft: ConnectionDraft): ServerSettings = when (route) {
    SettingsRoute.BACKUP -> ServerSettings(
        baseUrl = kept.baseUrl,
        cfAccessClientId = kept.cfAccessClientId,
        cfAccessClientSecret = kept.cfAccessClientSecret,
        whatsappBackupUrl = draft.whatsappBackupUrl.trim().trimEnd('/'),
        whatsappBackupToken = draft.whatsappBackupToken.trim(),
    )
    else -> ServerSettings(
        baseUrl = draft.server.trim().trimEnd('/'),
        cfAccessClientId = draft.cfAccessClientId.trim(),
        cfAccessClientSecret = draft.cfAccessClientSecret.trim(),
        whatsappBackupUrl = kept.whatsappBackupUrl,
        whatsappBackupToken = kept.whatsappBackupToken,
    )
}
