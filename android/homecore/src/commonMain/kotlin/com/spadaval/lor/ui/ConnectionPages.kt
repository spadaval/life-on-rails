package com.spadaval.lor.ui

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
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.spadaval.lor.lab.labAnchor

/*
 * Settings' own pages (lor-q5rj): the LoR server with Cloudflare Access, T3's pairing, the LAN
 * WhatsApp backup, Quick Capture and the tiles, and About. Each draws plain state and reports
 * taps; the app holds what is typed (saved across a fold and a rotation), checks it before it
 * saves, and does the work.
 */

/** What is typed for LoR and the LAN backup: one draft, so each page's Save checks it whole. */
data class ConnectionDraft(
    val server: String = "",
    val cfAccessClientId: String = "",
    val cfAccessClientSecret: String = "",
    val whatsappBackupUrl: String = "",
    val whatsappBackupToken: String = "",
    val device: String = "",
)

/**
 * A connection page: the [draft]; why it can't be saved as typed ([problem], from the last Save);
 * the line Save or Test connection left ([result]: "Saved.", "Checking…", or what the test found);
 * and whether the draft differs from what is saved ([dirty]).
 */
data class ConnectionUi(val draft: ConnectionDraft = ConnectionDraft(), val problem: String? = null, val result: String? = null, val dirty: Boolean = false)

class ConnectionActions(val change: (ConnectionDraft) -> Unit = {}, val save: () -> Unit = {}, val test: () -> Unit = {})

/** A field under its own name. */
@Composable
private fun Named(label: String, value: String, placeholder: String, anchor: String, secret: Boolean = false, onChange: (String) -> Unit) {
    Text(label.uppercase(), style = Type.label, modifier = Modifier.padding(top = 12.dp, bottom = 4.dp))
    Field(value, placeholder, Modifier.labAnchor(anchor), maxLines = 1, secret = secret, onChange = onChange)
}

@Composable
private fun Page(content: @Composable () -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 24.dp)) { content() }
}

/** Save, with what it found wrong over it and what it or the test said under it. */
@Composable
private fun SaveRow(ui: ConnectionUi, on: ConnectionActions, test: Boolean) {
    ui.problem?.let { Problem(it, Modifier.padding(top = 14.dp), anchor = "settings-problem") }
    Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(Modifier.labAnchor("settings-save")) { ActionButton("Save", primary = true, onClick = on.save) }
        if (test) Box(Modifier.labAnchor("settings-test")) { ActionButton("Test connection", onClick = on.test) }
    }
    val line = ui.result ?: "Not saved yet.".takeIf { ui.dirty }
    line?.let { Text(it, style = SmallText, modifier = Modifier.padding(top = 10.dp).labAnchor("settings-result")) }
}

@Composable
fun LorServerPage(ui: ConnectionUi, on: ConnectionActions) {
    val d = ui.draft
    Page {
        PageCard("LoR") {
            Text("Where this phone reads My Day and sends what its sensors collect.", style = SmallText)
            Named("LoR address", d.server, "https://lor.example.com", "settings-server") { on.change(d.copy(server = it)) }
            Named("This phone's name", d.device, "pixel-9a", "settings-device") { on.change(d.copy(device = it)) }
            Text("Recorded on everything this phone sends.", style = SmallText, modifier = Modifier.padding(top = 6.dp))
        }
        PageCard("Cloudflare Access") {
            Text("The Service Token that lets this phone through Cloudflare Access. Leave both empty on the tailnet.", style = SmallText)
            Named("Client ID", d.cfAccessClientId, "Client ID", "settings-cf-id") { on.change(d.copy(cfAccessClientId = it)) }
            Named("Client secret", d.cfAccessClientSecret, "Client secret", "settings-cf-secret", secret = true) { on.change(d.copy(cfAccessClientSecret = it)) }
        }
        Column(Modifier.padding(horizontal = 26.dp)) { SaveRow(ui, on, test = true) }
    }
}

@Composable
fun BackupPage(ui: ConnectionUi, on: ConnectionActions) {
    val d = ui.draft
    Page {
        PageCard("WhatsApp backup over the LAN") {
            Text(
                "WhatsApp's nightly backup goes to LoR over home Wi-Fi, still encrypted. It needs LoR's private address on the home network and the backup token from LoR's env file. Switch the WhatsApp sensor on under Sensors & Permissions.",
                style = SmallText,
            )
            Named("LAN address", d.whatsappBackupUrl, "http://192.168.1.10:3850", "settings-backup-url") { on.change(d.copy(whatsappBackupUrl = it)) }
            Named("Backup token", d.whatsappBackupToken, "At least 32 characters", "settings-backup-token", secret = true) { on.change(d.copy(whatsappBackupToken = it)) }
        }
        Column(Modifier.padding(horizontal = 26.dp)) { SaveRow(ui, on, test = false) }
    }
}

/** T3's pairing: the typed [address] and [token], whether it is [paired], a pairing under way ([busy]), and what the last try said. */
data class T3PairUi(val address: String = "", val token: String = "", val paired: Boolean = false, val busy: Boolean = false, val message: String? = null, val status: String = "")

class T3PairActions(
    val address: (String) -> Unit = {},
    val token: (String) -> Unit = {},
    val pair: () -> Unit = {},
    val scan: () -> Unit = {},
    val forget: () -> Unit = {},
)

@Composable
fun T3Page(ui: T3PairUi, on: T3PairActions) {
    Page {
        PageCard("T3 Code") {
            Text(ui.status, style = BodyText, modifier = Modifier.labAnchor("t3-status"))
            Text("The Agent page, Ask Agent and Live Updates read T3 through this pairing.", style = SmallText, modifier = Modifier.padding(top = 4.dp))
            Named("T3 server address", ui.address, "https://t3.example.com", "t3-address", onChange = on.address)
            Named("Pairing token or link", ui.token, "From T3's Settings, Devices", "t3-token", secret = true, onChange = on.token)
            Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ActionButton("Pair", primary = true, enabled = !ui.busy && ui.token.isNotBlank(), onClick = on.pair)
                ActionButton("Scan QR", enabled = !ui.busy, onClick = on.scan)
            }
            (if (ui.busy) "Pairing…" else ui.message)?.let { Text(it, style = SmallText, modifier = Modifier.padding(top = 10.dp)) }
        }
        if (ui.paired) PageCard("This pairing") {
            Text("Forgetting it signs this phone out of T3. Pair again to come back.", style = SmallText)
            Box(Modifier.padding(top = 10.dp)) { ActionButton("Forget", enabled = !ui.busy, onClick = on.forget) }
        }
    }
}

class CaptureActions(val addAskTile: () -> Unit = {}, val addTimerTile: () -> Unit = {}, val chooseAssistant: () -> Unit = {})

/** Quick Capture and the tiles: what opens them, and the system's askings that add a tile or set the assistant. */
@Composable
fun CapturePage(canAddTile: Boolean, on: CaptureActions) {
    Page {
        PageCard("Quick Capture") {
            Text(
                "One sheet for a task, a note or a prompt to the agent. It opens from a Home press while on Home, the capture button on Agent and My Day, the Ask tile, and the assistant gesture with LoR as the digital assistant, which attaches the screen.",
                style = SmallText,
            )
            Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (canAddTile) ActionButton("Add the Ask tile", onClick = on.addAskTile)
                ActionButton("Choose the assistant", onClick = on.chooseAssistant)
            }
        }
        PageCard("Timer") {
            Text("The Timer tile opens the timer's sheet over whatever is on screen. The same timer is a widget for Home (Home's overview, Widgets) and a card on My Day.", style = SmallText)
            if (canAddTile) Box(Modifier.padding(top = 12.dp)) { ActionButton("Add the Timer tile", onClick = on.addTimerTile) }
        }
    }
}

@Composable
fun AboutPage(version: String) {
    Page {
        PageCard("Life on Rails") {
            Text("Version $version", style = BodyText)
            Text(
                "Collects what the phone knows about your day and sends it to LoR on your box. Nothing goes anywhere else. " +
                    "Call audio is never read, and the screen only when you call LoR as the assistant, to send it with your prompt to T3.",
                style = SmallText,
                modifier = Modifier.padding(top = 8.dp),
            )
        }
    }
}
