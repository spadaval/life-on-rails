package com.spadaval.lor.ui

import android.Manifest
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.app.ActivityCompat
import androidx.health.connect.client.PermissionController
import androidx.lifecycle.compose.LifecycleResumeEffect
import com.spadaval.lor.collect.AppUsageCollector
import com.spadaval.lor.collect.CallCollector
import com.spadaval.lor.collect.HealthCollector
import com.spadaval.lor.collect.LocationCollector
import com.spadaval.lor.collect.SmsCollector
import com.spadaval.lor.collect.WhatsAppBackup
import com.spadaval.lor.data.OsGrant
import com.spadaval.lor.data.Prefs
import com.spadaval.lor.data.Queue
import com.spadaval.lor.data.Sensor
import com.spadaval.lor.sync.Sync
import kotlinx.coroutines.launch

/** Sensors & Permissions as the app holds it: what the page draws, and what its taps do. */
class SensorsHold(val ui: SensorsUi, val on: SensorsActions)

/**
 * Reads each sensor's switch and what Android grants it, the last sync and Live Updates' two
 * permissions, again on every resume, and asks for what is missing; `SensorsTab` draws it and
 * Settings' index counts its states.
 *
 * Switching a sensor on asks Android for its permission at once when it has none. A runtime
 * permission Android has stopped asking for (denied twice, or "Don't ask again") is [blocked]:
 * its button becomes App info, where it can still be allowed.
 */
@Composable
fun rememberSensors(): SensorsHold {
    val context = LocalContext.current
    val activity = context as ComponentActivity
    val prefs = remember { Prefs(context) }
    val scope = rememberCoroutineScope()
    var tick by remember { mutableIntStateOf(0) } // bump to re-read everything
    var syncing by remember { mutableStateOf(false) }
    /** Switches flipped while the page is open; the rest read from [Prefs]. */
    val on = remember { mutableStateMapOf<Sensor, Boolean>() }
    /** Sensors whose runtime permission Android no longer asks for. */
    val blocked = remember { mutableStateMapOf<Sensor, Boolean>() }
    /** The sensor whose permission is being asked for, so the answer is read against it. */
    var asked by remember { mutableStateOf<Sensor?>(null) }

    val apps = remember { AppUsageCollector(context, prefs) }
    val calls = remember { CallCollector(context, prefs) }
    val texts = remember { SmsCollector(context, prefs) }
    val health = remember { HealthCollector(context, prefs) }
    val location = remember { LocationCollector(context, prefs) }
    val whatsapp = remember { WhatsAppBackup(context, prefs) }

    LifecycleResumeEffect(Unit) {
        tick++
        onPauseOrDispose {}
    }

    /** A runtime permission's row: allowed, or what it needs, with App info once Android won't ask. */
    fun runtime(sensor: Sensor, granted: Boolean, needs: String, name: String): SensorAccess = when {
        granted -> SensorAccess(OsGrant.FULL, "Allowed.")
        blocked[sensor] == true -> SensorAccess(OsGrant.NONE, "Android won't ask again. Allow $name in App info, Permissions.", "App info")
        else -> SensorAccess(OsGrant.NONE, needs, "Allow")
    }

    // Health Connect answers asynchronously; its row says Checking until it has.
    var healthAccess by remember { mutableStateOf<SensorAccess?>(null) }
    LaunchedEffect(tick, blocked[Sensor.HEALTH]) {
        healthAccess = if (!health.available()) {
            SensorAccess(OsGrant.NONE, "Health Connect is not available on this phone.", "Open Health Connect")
        } else {
            val granted = health.granted()
            when {
                !granted.containsAll(HealthCollector.DATA_PERMISSIONS) -> runtime(Sensor.HEALTH, false, "Needs permission to read sleep, exercise, and steps.", "Health Connect")
                HealthCollector.BACKGROUND_PERMISSION !in granted -> SensorAccess(OsGrant.PARTIAL, "Allowed while the app is open. Allow background reading too, or it only syncs when you open the app.", "Allow in background")
                else -> SensorAccess(OsGrant.FULL, "Allowed, including in the background.")
            }
        }
    }
    // The rest are read where they stand, so no row is ever drawn before its grant is known.
    val access: Map<Sensor, SensorAccess> = remember(tick, healthAccess, blocked.toMap()) {
        buildMap {
            put(Sensor.APPS, if (apps.permitted()) SensorAccess(OsGrant.FULL, "Allowed.") else SensorAccess(OsGrant.NONE, "Needs Usage access: find Life on Rails in the list and switch it on.", "Open Usage access"))
            put(Sensor.CALLS, runtime(Sensor.CALLS, calls.permitted(), "Needs permission to read the call log.", "Call logs"))
            put(Sensor.TEXTS, runtime(Sensor.TEXTS, texts.permitted(), "Needs permission to read texts.", "SMS"))
            healthAccess?.let { put(Sensor.HEALTH, it) }
            put(Sensor.LAUNCHES, SensorAccess(OsGrant.FULL, "Needs no permission: the launcher records its own taps."))
            put(Sensor.WHATSAPP, when {
                !whatsapp.permitted() -> SensorAccess(OsGrant.NONE, "Needs All files access, to read WhatsApp's backup in Android/media.", "Allow")
                !whatsapp.file().isFile -> SensorAccess(OsGrant.PARTIAL, "Allowed, but there is no backup yet. In WhatsApp: Settings > Chats > Chat backup > End-to-end encrypted backup, choose the 64-digit key, then Back up.")
                else -> SensorAccess(OsGrant.FULL, "Allowed. Last backup ${ago(whatsapp.file().lastModified(), System.currentTimeMillis())}.")
            })
            put(Sensor.LOCATION, when {
                !location.foregroundPermitted() -> runtime(Sensor.LOCATION, false, "Needs location permission.", "Location")
                !location.backgroundPermitted() -> SensorAccess(OsGrant.PARTIAL, "Allowed while the app is open. Choose \"Allow all the time\" so it works in the background.", "Allow all the time")
                else -> SensorAccess(OsGrant.FULL, "Allowed all the time.")
            })
        }
    }

    val permissions = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
        // Refused, and Android wouldn't show its question again: from here the way in is App info.
        asked?.let { sensor ->
            val refused = result.filterValues { !it }.keys
            if (refused.isNotEmpty() && refused.none { ActivityCompat.shouldShowRequestPermissionRationale(activity, it) }) blocked[sensor] = true
            if (refused.isEmpty()) blocked.remove(sensor)
        }
        asked = null
        tick++
    }
    var healthRefusals by rememberSaveable { mutableStateOf(0) }
    val healthPermissions = rememberLauncherForActivityResult(PermissionController.createRequestPermissionResultContract()) { granted ->
        // Health Connect stops showing its question after two refusals; keep the first refusal/partial grant retryable.
        val (nextRefusals, isBlocked) = nextHealthBlock(healthRefusals, granted.containsAll(HealthCollector.DATA_PERMISSIONS))
        healthRefusals = nextRefusals
        if (isBlocked) blocked[Sensor.HEALTH] = true else blocked.remove(Sensor.HEALTH)
        tick++
    }

    fun open(intent: Intent, fallback: Intent? = null) {
        try {
            context.startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            fallback?.let { runCatching { context.startActivity(it) } }
        }
    }
    fun appInfo() = open(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)))
    fun ask(sensor: Sensor, vararg names: String) {
        asked = sensor
        permissions.launch(arrayOf(*names))
    }

    fun request(sensor: Sensor) {
        if (blocked[sensor] == true) return appInfo()
        when (sensor) {
            Sensor.APPS -> open(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, Uri.parse("package:${context.packageName}")), Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
            Sensor.CALLS -> ask(sensor, Manifest.permission.READ_CALL_LOG)
            Sensor.WHATSAPP -> open(Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:${context.packageName}")))
            Sensor.TEXTS -> ask(sensor, Manifest.permission.READ_SMS)
            Sensor.LAUNCHES -> {} // needs no permission: the launcher records its own taps
            Sensor.HEALTH -> if (health.available()) {
                healthPermissions.launch(HealthCollector.ALL_PERMISSIONS)
            } else {
                open(Intent("androidx.health.ACTION_HEALTH_CONNECT_SETTINGS"))
            }
            // Android asks for background location separately, after the foreground grant.
            Sensor.LOCATION -> if (!location.foregroundPermitted()) {
                ask(sensor, Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
            } else {
                ask(sensor, Manifest.permission.ACCESS_BACKGROUND_LOCATION)
            }
        }
    }

    val live = rememberLiveUpdates()
    val pending = remember(tick) { Queue(context).count() }
    return SensorsHold(
        SensorsUi(
            SyncUi(prefs.lastSyncAt, prefs.lastSyncSummary, prefs.uploadedTotal, prefs.lastUploadAt, pending, prefs.lastSyncErrors, syncing),
            on = Sensor.entries.associateWith { on[it] ?: prefs.enabled(it) },
            access = access,
            now = System.currentTimeMillis(),
            liveUpdates = live.ui,
        ),
        SensorsActions(
            sync = {
                scope.launch {
                    syncing = true
                    Sync.run(context)
                    syncing = false
                    tick++
                }
            },
            turn = { sensor, it ->
                on[sensor] = it
                prefs.setEnabled(sensor, it)
                // On with nothing granted collects nothing: ask for it now, not on some later visit.
                if (it && access[sensor]?.grant == OsGrant.NONE) request(sensor)
            },
            request = ::request,
            allowNotifications = live.allow,
            turnOnLiveUpdates = {
                if (Build.VERSION.SDK_INT >= 36) runCatching {
                    context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_PROMOTION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
                }
            },
        ),
    )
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

/** Health Connect stops showing its prompt after two refusals; a first refusal or partial grant stays retryable. */
internal fun nextHealthBlock(refusalsBefore: Int, allGranted: Boolean): Pair<Int, Boolean> {
    if (allGranted) return 0 to false
    val next = refusalsBefore + 1
    return next to (next >= 2)
}
