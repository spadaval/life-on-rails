package com.spadaval.lor.data

import com.spadaval.lor.net.ServerSettings
import android.content.Context
import android.os.Build
import androidx.core.content.edit

/** Settings and sync state. Small, so SharedPreferences. */
class Prefs(context: Context) {
    private val p = context.getSharedPreferences("lor", Context.MODE_PRIVATE)

    val serverUrl: String get() = p.getString("server_url", null) ?: DEFAULT_SERVER

    var serverSettings: ServerSettings
        get() {
            val saved = p.all
            return ServerSettings(
                saved["server_url"] as? String ?: DEFAULT_SERVER,
                saved["cfAccessClientId"] as? String ?: "",
                saved["cfAccessClientSecret"] as? String ?: "",
                saved["whatsappBackupUrl"] as? String ?: "",
                saved["whatsappBackupToken"] as? String ?: "",
            )
        }
        set(value) = p.edit {
            putString("server_url", value.baseUrl)
            putString("cfAccessClientId", value.cfAccessClientId)
            putString("cfAccessClientSecret", value.cfAccessClientSecret)
            putString("whatsappBackupUrl", value.whatsappBackupUrl)
            putString("whatsappBackupToken", value.whatsappBackupToken)
        }

    var deviceName: String
        get() = p.getString("device_name", null) ?: defaultDeviceName()
        set(value) = p.edit { putString("device_name", value.trim().lowercase().replace(Regex("[^a-z0-9-]+"), "-")) }

    fun enabled(sensor: Sensor): Boolean = p.getBoolean("on_${sensor.key}", sensor.defaultOn)
    fun setEnabled(sensor: Sensor, on: Boolean) = p.edit { putBoolean("on_${sensor.key}", on) }

    /** Where a collector got to, in epoch milliseconds. 0 = never ran. */
    fun cursor(name: String): Long = p.getLong("cursor_$name", 0L)
    fun setCursor(name: String, value: Long) = p.edit { putLong("cursor_$name", value) }

    var lastSyncAt: Long
        get() = p.getLong("last_sync_at", 0L)
        set(value) = p.edit { putLong("last_sync_at", value) }

    /** One line about the last sync, for the Sync screen. */
    var lastSyncSummary: String
        get() = p.getString("last_sync_summary", null) ?: "Never synced."
        set(value) = p.edit { putString("last_sync_summary", value) }

    var lastSyncErrors: String
        get() = p.getString("last_sync_errors", null) ?: ""
        set(value) = p.edit { putString("last_sync_errors", value) }

    var lastUploadAt: Long
        get() = p.getLong("last_upload_at", 0L)
        set(value) = p.edit { putLong("last_upload_at", value) }

    /** The WhatsApp backup last uploaded, as "modified-ms:size", so an unchanged one is not sent again. */
    var whatsappUploaded: String
        get() = p.getString("whatsapp_uploaded", null) ?: ""
        set(value) = p.edit { putString("whatsapp_uploaded", value) }

    /** Home's set-up card has been finished or dismissed once (launcher polish 3.5). What this phone has been through, so not in `layout.json`. */
    var setupDone: Boolean
        get() = p.getBoolean("setup_done", false)
        set(value) = p.edit { putBoolean("setup_done", value) }

    var uploadedTotal: Long
        get() = p.getLong("uploaded_total", 0L)
        set(value) = p.edit { putLong("uploaded_total", value) }

    /** Latest assistant message id for which a local notification was shown or marked read. */
    var lastNotifiedAssistantMessageId: String
        get() = p.getString("last_notified_assistant_msg_id", null) ?: ""
        set(value) = p.edit { putString("last_notified_assistant_msg_id", value) }

    companion object {
        val DEFAULT_SERVER = if (com.spadaval.lor.BuildConfig.NOTE_REHEARSAL) "" else "http://buildbot.tail47515a.ts.net:3847"

        /** "Pixel 9a" becomes "pixel-9a", the phone's name on the tailnet. */
        fun defaultDeviceName(): String = Build.MODEL.lowercase().replace(Regex("[^a-z0-9]+"), "-").trim('-').ifEmpty { "android" }
    }
}
