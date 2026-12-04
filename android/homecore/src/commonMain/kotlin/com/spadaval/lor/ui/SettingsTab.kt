package com.spadaval.lor.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp

/**
 * The Settings tab: the typed [server] and [device], the line Save or Test connection left
 * ([result]: "Saved.", "Checking…", or what the test found), whether the system can add the Ask
 * tile, and the app's [version].
 */
data class SettingsUi(
    val server: String = "",
    val device: String = "",
    val result: String? = null,
    val canAddTile: Boolean = true,
    val liveUpdates: LiveUpdatesUi = LiveUpdatesUi(),
    val version: String = "",
    val cfAccessClientId: String = "",
    val cfAccessClientSecret: String = "",
    val whatsappBackupUrl: String = "",
    val whatsappBackupToken: String = "",
)

/** Whether LoR may post notifications ([notify]) and promote them to Live Updates ([promote]). */
data class LiveUpdatesUi(val notify: Boolean = true, val promote: Boolean = true)

class SettingsActions(
    val server: (String) -> Unit = {},
    val device: (String) -> Unit = {},
    val cfAccessClientId: (String) -> Unit = {},
    val cfAccessClientSecret: (String) -> Unit = {},
    val whatsappBackupUrl: (String) -> Unit = {},
    val whatsappBackupToken: (String) -> Unit = {},
    val save: () -> Unit = {},
    val test: () -> Unit = {},
    val addTile: () -> Unit = {},
    val chooseAssistant: () -> Unit = {},
    val allowNotifications: () -> Unit = {},
    val turnOnLiveUpdates: () -> Unit = {},
)

@Composable
fun SettingsTab(ui: SettingsUi, on: SettingsActions, t3Pairing: @Composable () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
        Section("Pairing") {
            OutlinedTextField(value = ui.server, onValueChange = on.server, label = { Text("LoR address") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = ui.cfAccessClientId, onValueChange = on.cfAccessClientId, label = { Text("Cloudflare client ID") },
                singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = ui.cfAccessClientSecret, onValueChange = on.cfAccessClientSecret, label = { Text("Cloudflare client secret") },
                visualTransformation = PasswordVisualTransformation(), singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = ui.whatsappBackupUrl, onValueChange = on.whatsappBackupUrl, label = { Text("WhatsApp backup LAN address") },
                singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = ui.whatsappBackupToken, onValueChange = on.whatsappBackupToken, label = { Text("WhatsApp backup token") },
                visualTransformation = PasswordVisualTransformation(), singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = ui.device, onValueChange = on.device, label = { Text("This phone's name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            Text("Recorded on everything this phone sends.", style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(vertical = 6.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(shape = androidx.compose.ui.graphics.RectangleShape, onClick = on.save) { Text("Save") }
                OutlinedButton(shape = androidx.compose.ui.graphics.RectangleShape, onClick = on.test) { Text("Test connection") }
            }
            ui.result?.let { Text(it, modifier = Modifier.padding(top = 8.dp)) }
            t3Pairing()
        }
        Section("Quick send") {
            Text(
                "Send a prompt to T3 from anywhere: the Ask tile in Quick Settings, a home press while on home, " +
                    "or the assistant gesture with LoR as the digital assistant, which attaches the screen.",
                style = MaterialTheme.typography.bodySmall,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
                if (ui.canAddTile) OutlinedButton(shape = androidx.compose.ui.graphics.RectangleShape, onClick = on.addTile) { Text("Add the Ask tile") }
                OutlinedButton(shape = androidx.compose.ui.graphics.RectangleShape, onClick = on.chooseAssistant) { Text("Choose the assistant") }
            }
        }
        Section("Live Updates") {
            LiveUpdates(ui.liveUpdates, on)
        }
        Section("About") {
            Text("Life on Rails ${ui.version}", style = MaterialTheme.typography.bodyMedium)
            Text(
                "Collects what the phone knows about your day and sends it to LoR on your box. Nothing goes anywhere else. " +
                    "Call audio is never read, and the screen only when you call LoR as the assistant, to send it with your prompt to T3.",
                style = MaterialTheme.typography.bodySmall,
            )
        }
    }
}

/** Whether running T3 turns can show as Live Updates, with a way to fix what's off. */
@Composable
private fun LiveUpdates(ui: LiveUpdatesUi, on: SettingsActions) {
    Text(
        "While a T3 turn runs, it shows in the status bar and on the lock screen, silently, until it ends. Tap it to open the thread.",
        style = MaterialTheme.typography.bodySmall,
    )
    Text(
        when {
            !ui.notify -> "Off: LoR may not post notifications."
            !ui.promote -> "Shown as ordinary notifications: Live Updates are off for LoR."
            else -> "On."
        },
        style = MaterialTheme.typography.bodyMedium,
        modifier = Modifier.padding(top = 8.dp),
    )
    if (!ui.notify) OutlinedButton(shape = androidx.compose.ui.graphics.RectangleShape, onClick = on.allowNotifications, modifier = Modifier.padding(top = 8.dp)) {
        Text("Allow notifications")
    } else if (!ui.promote) OutlinedButton(shape = androidx.compose.ui.graphics.RectangleShape, onClick = on.turnOnLiveUpdates, modifier = Modifier.padding(top = 8.dp)) { Text("Turn on Live Updates") }
}

@Composable
fun T3PairingFields(
    address: String, token: String, paired: Boolean, busy: Boolean, message: String?,
    addressChanged: (String) -> Unit, tokenChanged: (String) -> Unit,
    pair: () -> Unit, scan: () -> Unit, forget: () -> Unit,
) {
    Text("T3 Code", style = Type.title, modifier = Modifier.padding(top = 16.dp))
    OutlinedTextField(address, addressChanged, label = { Text("T3 server address") }, singleLine = true, modifier = Modifier.fillMaxWidth())
    OutlinedTextField(token, tokenChanged, label = { Text("Pairing token or link") }, singleLine = true,
        visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth())
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Button(shape = androidx.compose.ui.graphics.RectangleShape, onClick = pair, enabled = !busy && token.isNotBlank()) { Text("Pair") }
        OutlinedButton(shape = androidx.compose.ui.graphics.RectangleShape, onClick = scan, enabled = !busy) { Text("Scan QR") }
        if (paired) OutlinedButton(shape = androidx.compose.ui.graphics.RectangleShape, onClick = forget, enabled = !busy) { Text("Forget") }
    }
    Text(if (busy) "Pairing…" else message ?: if (paired) "Paired." else "Not paired.", style = Type.bodySmall)
}
