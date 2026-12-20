package com.spadaval.lor.quicksend

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.spadaval.lor.data.Prefs
import com.spadaval.lor.net.ServerSettings
import com.spadaval.lor.ui.ActionButton
import com.spadaval.lor.ui.Field
import com.spadaval.lor.ui.LorTheme

/** Only this build can configure a fictional, unauthenticated loopback fixture. No intent config. */
class NoteRehearsalActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { LorTheme {
            val prefs = remember { Prefs(this) }
            var address by remember { mutableStateOf(prefs.serverUrl) }
            var error by remember { mutableStateOf<String?>(null) }
            Column(Modifier.padding(24.dp)) {
                Text("Note rehearsal: loopback fixture only")
                Field(address, "http://127.0.0.1:3857", onChange = { address = it })
                error?.let { Text(it) }
                ActionButton("Configure fixture") {
                    val config = ServerSettings(address)
                    error = config.problem()
                    if (error == null) { prefs.serverSettings = config; prefs.deviceName = "fictional-phone" }
                }
                ActionButton("Open Quick Capture") { QuickSend.open(this@NoteRehearsalActivity, QuickSend.From.MY_DAY) }
            }
        } }
    }
}
