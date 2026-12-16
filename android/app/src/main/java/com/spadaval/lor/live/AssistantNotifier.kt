package com.spadaval.lor.live

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.pm.PackageManager
import android.util.Log
import com.spadaval.lor.MainActivity
import com.spadaval.lor.R
import com.spadaval.lor.data.Prefs
import com.spadaval.lor.lor.AssistantAlerts
import com.spadaval.lor.lor.LorAssistant

/**
 * Calm local notifications for new unread assistant messages fetched via [com.spadaval.lor.sync.Sync]
 * or foreground reads. Uses [AssistantAlerts.plan] so each new assistant message notifies once and
 * clears automatically once read.
 */
object AssistantNotifier {
    const val CHANNEL = "assistant_messages"
    private const val NOTIFICATION_ID = 7
    private const val TAG = "LorAssistantNotify"

    /** True while the user is actively viewing the Assistant destination in the LoR app. */
    @Volatile
    var isDestinationOpen: Boolean = false

    fun update(context: Context, assistant: LorAssistant) {
        val app = context.applicationContext
        val prefs = Prefs(app)
        val manager = app.getSystemService(NotificationManager::class.java) ?: return
        when (val plan = AssistantAlerts.plan(assistant, prefs.lastNotifiedAssistantMessageId.ifEmpty { null })) {
            AssistantAlerts.AlertPlan.Clear -> {
                manager.cancel(NOTIFICATION_ID)
            }
            AssistantAlerts.AlertPlan.Keep -> Unit
            is AssistantAlerts.AlertPlan.Notify -> {
                if (isDestinationOpen) return
                if (app.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
                ensureChannel(manager)
                val openIntent = MainActivity.assistantIntent(app, inbox = true)
                val pending = PendingIntent.getActivity(
                    app,
                    NOTIFICATION_ID,
                    openIntent,
                    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
                )
                val builder = Notification.Builder(app, CHANNEL)
                    .setSmallIcon(R.drawable.ic_live_turn)
                    .setContentTitle(plan.title)
                    .setContentText(plan.latestText)
                    .setCategory(Notification.CATEGORY_MESSAGE)
                    .setAutoCancel(true)
                    .setOnlyAlertOnce(false)
                    .setContentIntent(pending)
                if (plan.previewLines.size > 1) {
                    val style = Notification.InboxStyle().setBigContentTitle(plan.title)
                    plan.previewLines.forEach { style.addLine(it) }
                    builder.setStyle(style)
                } else {
                    builder.setStyle(Notification.BigTextStyle().bigText(plan.latestText))
                }
                manager.notify(NOTIFICATION_ID, builder.build())
                prefs.lastNotifiedAssistantMessageId = plan.latestId
                Log.i(TAG, "notified assistant message ${plan.latestId} (${plan.unreadCount} unread)")
            }
        }
    }

    /** Clears the notification and records [latestMessageId] as seen when the owner marks messages read. */
    fun markRead(context: Context, latestMessageId: String) {
        val app = context.applicationContext
        Prefs(app).lastNotifiedAssistantMessageId = latestMessageId
        app.getSystemService(NotificationManager::class.java)?.cancel(NOTIFICATION_ID)
    }

    private fun ensureChannel(manager: NotificationManager) {
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL, "Assistant messages", NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = "Messages and updates from your LoR assistant."
                setShowBadge(true)
            },
        )
    }
}
