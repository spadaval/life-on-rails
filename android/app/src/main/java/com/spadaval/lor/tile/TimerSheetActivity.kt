package com.spadaval.lor.tile

import android.content.Context
import android.content.Intent
import android.graphics.Color as AndroidColor
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.remember
import com.spadaval.lor.agent.panelUi
import com.spadaval.lor.agent.rememberAgentModel
import com.spadaval.lor.agent.rememberPanelActions
import com.spadaval.lor.agent.timerActions
import com.spadaval.lor.ui.LorTheme
import com.spadaval.lor.ui.TimerSheet

/**
 * The timer's sheet (lor-q5rj), in its own translucent task so the Quick Settings tile opens it
 * over whatever is on screen, whether or not Home has the Timer widget. It draws the same card and
 * picker as the widget and My Day (homecore's `TimerView.kt`), from the same reader and writes
 * ([com.spadaval.lor.LorApp.reads], [com.spadaval.lor.LorApp.writes]), which it holds while it is
 * started. It closes when it leaves the screen; a write under way still finishes.
 */
class TimerSheetActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(SystemBarStyle.dark(AndroidColor.TRANSPARENT), SystemBarStyle.dark(AndroidColor.TRANSPARENT))
        setContent {
            LorTheme {
                val model = rememberAgentModel(t3 = false)
                val on = rememberPanelActions(model)
                BackHandler { finish() }
                TimerSheet(panelUi(model).lor.timer(), remember(on) { on.timerActions() }, close = { finish() })
            }
        }
    }

    override fun onStop() {
        // A sheet left behind would come back stale.
        if (!isChangingConfigurations) finish()
        super.onStop()
    }

    companion object {
        fun intent(context: Context): Intent =
            Intent(context, TimerSheetActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
}
