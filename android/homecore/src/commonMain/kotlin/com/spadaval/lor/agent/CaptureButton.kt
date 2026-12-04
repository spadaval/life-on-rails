package com.spadaval.lor.agent

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.spadaval.lor.ui.*

enum class CaptureKind(val label: String, val wire: String) {
    TASK("Task", "task"), NOTE("Note to inbox", "note"), ASK("Ask agent", "ask")
}

@Composable
internal fun CaptureButton(on: PanelActions) {
    var menu by remember { mutableStateOf(false) }
    var kind by rememberSaveable { mutableStateOf<CaptureKind?>(null) }
    var draft by rememberSaveable { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    Column(Modifier.padding(horizontal = 14.dp)) {
        Pill("Quick capture") { menu = true }
        DropdownMenu(menu, { menu = false }) {
            CaptureKind.entries.forEach { choice ->
                MenuItem(choice.label) { menu = false; kind = choice; error = null }
            }
        }
    }
    val choice = kind ?: return
    val close = { if (!sending) { kind = null; draft = "" } }
    AlertDialog(
        onDismissRequest = close,
        title = { Text(choice.label) },
        text = {
            Column {
                if (sending) Text("Sending…") else Field(draft, choice.label) { draft = it }
                error?.let { Text(it, color = Bad) }
            }
        },
        confirmButton = {
            Pill(if (choice == CaptureKind.ASK) "Queue for agent" else "Save", primary = true, enabled = !sending && draft.isNotBlank()) {
                sending = true
                error = null
                on.capture(choice, draft) { failure ->
                    sending = false
                    error = failure
                    if (failure == null) { kind = null; draft = "" }
                }
            }
        },
        dismissButton = { Pill("Cancel", enabled = !sending, onClick = close) },
    )
}
