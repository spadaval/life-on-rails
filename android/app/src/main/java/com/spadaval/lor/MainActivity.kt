package com.spadaval.lor

import android.app.role.RoleManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import com.spadaval.lor.lor.DayPage
import com.spadaval.lor.t3.T3Connection
import com.spadaval.lor.ui.LorTheme
import com.spadaval.lor.ui.SettingsApp
import com.spadaval.lor.ui.SettingsRoute

/**
 * A normal launch opens Today (or the DayPage named by `tab` / `page`, such as Assistant).
 * Settings shortcuts and health rationale intents go straight to Settings.
 *
 * The manifest has it ride out a fold, a rotation and a keyboard (`configChanges`), so the screen
 * is not rebuilt under a half-typed field.
 */
class MainActivity : ComponentActivity() {
    private lateinit var connection: T3Connection
    private var launchIntent by mutableStateOf<Intent?>(null)
    private var launchSeq by mutableStateOf(0)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Light bar icons: the app is dark whatever the system's mode (launcher polish 6.1).
        enableEdgeToEdge(SystemBarStyle.dark(android.graphics.Color.TRANSPARENT), SystemBarStyle.dark(android.graphics.Color.TRANSPARENT))
        connection = T3Connection.get(applicationContext)
        launchIntent = intent
        setContent {
            val current = launchIntent ?: intent
            val rawPage = current.getStringExtra(EXTRA_PAGE)
            val requestedTab = current.getStringExtra(EXTRA_TAB) ?: rawPage
            val dayTab = DayPage.entries.firstOrNull { it.name.equals(requestedTab, ignoreCase = true) }
            val inbox = current.getBooleanExtra(EXTRA_INBOX, false)
            // Exported, so any app can pass any name: one no page has is the index.
            val start = if (current.action in HEALTH_RATIONALE) SettingsRoute.SENSORS else SettingsRoute.of(rawPage)
            val settings = current.action in HEALTH_RATIONALE || (current.hasExtra(EXTRA_PAGE) && dayTab == null)
            LorTheme {
                if (settings) key(start) { SettingsApp(start) }
                else DayApp(initialPage = dayTab ?: DayPage.TODAY, initialAssistantInbox = inbox, launchSeq = launchSeq) {
                    startActivity(Intent(this, MainActivity::class.java).putExtra(EXTRA_PAGE, SettingsRoute.INDEX.id))
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        launchIntent = intent
        launchSeq++
    }

    override fun onStart() {
        super.onStart()
        // The index says how T3 stands now, so the connection is held while Settings shows.
        connection.start()
    }

    override fun onStop() {
        connection.stop()
        super.onStop()
    }

    companion object {
        private const val EXTRA_PAGE = "page"
        private const val EXTRA_TAB = "tab"
        private const val EXTRA_INBOX = "assistant_inbox"
        /** Health Connect's and Android's asks for why the app reads health data. */
        private val HEALTH_RATIONALE = setOf("androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE", "android.intent.action.VIEW_PERMISSION_USAGE")

        /** Settings in its own task, on [page] (its index when none is named). */
        fun open(context: Context, page: SettingsRoute = SettingsRoute.INDEX) = context.startActivity(intent(context, page))

        fun intent(context: Context, page: SettingsRoute = SettingsRoute.INDEX): Intent =
            Intent(context, MainActivity::class.java).putExtra(EXTRA_PAGE, page.id)
                // CLEAR_TOP so a running copy starts again on the page asked for.
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)

        /** Opens the LoR app directly on the Assistant destination. */
        fun openAssistant(context: Context, inbox: Boolean = false) = context.startActivity(assistantIntent(context, inbox))

        fun assistantIntent(context: Context, inbox: Boolean = false): Intent =
            Intent(context, MainActivity::class.java)
                .putExtra(EXTRA_TAB, DayPage.ASSISTANT.name.lowercase())
                .putExtra(EXTRA_INBOX, inbox)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
}

/** Whether LoR is the default home app. */
fun isHome(context: Context): Boolean = context.getSystemService(RoleManager::class.java).isRoleHeld(RoleManager.ROLE_HOME)

/** The system's own question, "Set LoR as your default home app?" (Kvaesitso's `PermissionsManager` asks the same way). */
@Composable
fun rememberAskForHome(onResult: () -> Unit): () -> Unit {
    val context = LocalContext.current
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { onResult() }
    return { launcher.launch(context.getSystemService(RoleManager::class.java).createRequestRoleIntent(RoleManager.ROLE_HOME)) }
}
