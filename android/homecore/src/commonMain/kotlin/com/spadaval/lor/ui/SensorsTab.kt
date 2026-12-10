package com.spadaval.lor.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.spadaval.lor.data.OsGrant
import com.spadaval.lor.data.Sensor
import com.spadaval.lor.data.SensorState
import com.spadaval.lor.lab.labAnchor

/*
 * Sensors & Permissions (lor-q5rj). A sensor's row says one thing, [SensorState], worked out from
 * its switch in LoR and what Android grants it. Its switch shows whether it collects, so a sensor
 * that is on in LoR and not allowed by Android reads "Needs permission" with the switch off and the
 * button that asks, never an on switch over an error.
 */

/**
 * What Android grants a sensor ([grant]), the row's words about it ([detail]), and the button that
 * gets more of it ([action]: "Allow", a page of the system's settings, or "App info" once Android
 * has stopped asking); null when there is nothing more to get.
 */
data class SensorAccess(val grant: OsGrant, val detail: String, val action: String? = null)

/** The Sync card: the last sync and upload (epoch ms, 0 for never), the summary and errors it left, and what waits. */
data class SyncUi(
    val lastSyncAt: Long = 0,
    val summary: String = "Never synced.",
    val uploadedTotal: Long = 0,
    val lastUploadAt: Long = 0,
    val pending: Long = 0,
    /** One per line; blank for none. */
    val errors: String = "",
    val syncing: Boolean = false,
)

/** Whether LoR may post notifications ([notify]) and promote them to Live Updates ([promote]). */
data class LiveUpdatesUi(val notify: Boolean = true, val promote: Boolean = true)

/** The page: the Sync card, each sensor's switch in LoR ([on]) and its access once read (absent until then), and Live Updates. */
data class SensorsUi(
    val sync: SyncUi = SyncUi(),
    val on: Map<Sensor, Boolean> = emptyMap(),
    val access: Map<Sensor, SensorAccess> = emptyMap(),
    val now: Long = 0,
    val liveUpdates: LiveUpdatesUi = LiveUpdatesUi(),
) {
    /** [sensor]'s one state; null until Android's grant has been read. */
    fun state(sensor: Sensor): SensorState? {
        val enabled = on[sensor] ?: sensor.defaultOn
        if (!enabled) return SensorState.OFF
        return access[sensor]?.let { SensorState.of(true, it.grant) }
    }

    /** Every sensor's state that is known. */
    val states: List<SensorState> get() = Sensor.entries.mapNotNull(::state)
}

class SensorsActions(
    val sync: () -> Unit = {},
    /** Switches a sensor on or off in LoR. Switching one on that Android doesn't allow asks for the permission at once. */
    val turn: (Sensor, Boolean) -> Unit = { _, _ -> },
    /** The sensor's [SensorAccess.action]: a permission, or a page of the system's settings. */
    val request: (Sensor) -> Unit = {},
    val allowNotifications: () -> Unit = {},
    val turnOnLiveUpdates: () -> Unit = {},
)

@Composable
fun SensorsTab(ui: SensorsUi, on: SensorsActions) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 24.dp)) {
        val sync = ui.sync
        PageCard("Sync") {
            // Before the first sync the summary says so by itself.
            Text(if (sync.lastSyncAt == 0L) sync.summary else "Last sync ${ago(sync.lastSyncAt, ui.now)}. ${sync.summary}", style = BodyText)
            Text(
                "Uploaded ${sync.uploadedTotal} so far; last upload ${ago(sync.lastUploadAt, ui.now)}." + if (sync.pending > 0) " ${sync.pending} waiting." else "",
                style = SmallText,
                modifier = Modifier.padding(top = 4.dp),
            )
            if (sync.errors.isNotBlank()) Problem(sync.errors, Modifier.padding(top = 10.dp), anchor = "sync-errors")
            Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.labAnchor("sync-now")) { ActionButton(if (sync.syncing) "Syncing…" else "Sync now", primary = true, enabled = !sync.syncing, onClick = on.sync) }
                Text("Runs by itself about every 15 minutes.", style = SmallText, modifier = Modifier.padding(start = 12.dp))
            }
        }
        for (sensor in Sensor.entries) SensorCard(sensor, ui.state(sensor), ui.access[sensor], on)
        PageCard("Live Updates") { LiveUpdates(ui.liveUpdates, on) }
    }
}

@Composable
private fun SensorCard(sensor: Sensor, state: SensorState?, access: SensorAccess?, on: SensorsActions) {
    PageCard(modifier = Modifier.labAnchor("sensor:${sensor.key}")) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f).padding(end = 12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(sensor.label, style = BodyText, modifier = Modifier.weight(1f, fill = false))
                    StateChip(state)
                }
                Text(sensor.description, style = SmallText, modifier = Modifier.padding(top = 2.dp))
            }
            // The switch says whether it collects. Until the grant is read it says nothing and takes no tap.
            LorSwitch(
                state?.collects == true,
                { on.turn(sensor, it) },
                Modifier.semantics { contentDescription = sensor.label }.labAnchor("sensor-switch:${sensor.key}"),
                enabled = state != null,
            )
        }
        if (state == null || state == SensorState.OFF || access == null) return@PageCard
        Text(access.detail, style = SmallText.copy(color = if (state == SensorState.ACTIVE) Mute else Txt), modifier = Modifier.padding(top = 10.dp))
        if (access.action != null || state == SensorState.NEEDS_PERMISSION) {
            Row(Modifier.fillMaxWidth().padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                access.action?.let { label ->
                    Box(Modifier.labAnchor("sensor-action:${sensor.key}")) {
                        ActionButton(label, primary = state == SensorState.NEEDS_PERMISSION) { on.request(sensor) }
                    }
                }
                // On in LoR and collecting nothing: the switch is already off, so this is how it is put off for good.
                if (state == SensorState.NEEDS_PERMISSION) ActionButton("Turn off") { on.turn(sensor, false) }
            }
        }
    }
}

/** The sensor's one state as a chip: amber only when it collects everything. Nothing here is red: none of these is a failure. */
@Composable
private fun StateChip(state: SensorState?) {
    val (label, color) = when (state) {
        null -> "Checking…" to Dim
        SensorState.OFF -> state.label to Dim
        SensorState.NEEDS_PERMISSION, SensorState.LIMITED -> state.label to Txt
        SensorState.ACTIVE -> state.label to Or
    }
    Text(
        label.uppercase(),
        style = Type.label.copy(color = color),
        maxLines = 1,
        modifier = Modifier.background(Raised, Round.pill).padding(horizontal = 8.dp, vertical = 3.dp),
    )
}

/** Whether running T3 turns can show as Live Updates, with a way to fix what's off. */
@Composable
private fun LiveUpdates(ui: LiveUpdatesUi, on: SensorsActions) {
    Text(
        when {
            !ui.notify -> "Off: LoR may not post notifications."
            !ui.promote -> "Shown as ordinary notifications: Live Updates are off for LoR."
            else -> "On."
        },
        style = BodyText,
    )
    Text(
        "While a T3 turn runs, it shows in the status bar and on the lock screen, silently, until it ends. Tap it to open the thread.",
        style = SmallText,
        modifier = Modifier.padding(top = 4.dp),
    )
    if (!ui.notify) Box(Modifier.padding(top = 10.dp)) { ActionButton("Allow notifications", onClick = on.allowNotifications) }
    else if (!ui.promote) Box(Modifier.padding(top = 10.dp)) { ActionButton("Turn on Live Updates", onClick = on.turnOnLiveUpdates) }
}
