package com.spadaval.lor.collect

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import com.spadaval.lor.net.BackupWifi
import java.net.HttpURLConnection
import java.net.Proxy
import java.net.URL
import android.os.Environment
import com.spadaval.lor.data.Prefs
import com.spadaval.lor.net.LorClient
import java.io.File

internal data class NetworkInfo(
    val hasWifi: Boolean,
    val notVpn: Boolean,
    val notMetered: Boolean,
) {
    val isUnmeteredWifi: Boolean get() = hasWifi && notVpn && notMetered
}

internal fun <T> selectUnmeteredWifi(candidates: List<T>, inspect: (T) -> NetworkInfo?): T? =
    candidates.firstOrNull { inspect(it)?.isUnmeteredWifi == true }

/**
 * WhatsApp's nightly local backup, uploaded as it is (still encrypted) for the
 * server to decrypt with the owner's 64-digit key. Not an observation sensor:
 * the server turns the backup into observations. Needs "All files access",
 * which reaches Android/media but not WhatsApp's private folder.
 */
class WhatsAppBackup(private val context: Context, private val prefs: Prefs) {

    fun permitted(): Boolean = Environment.isExternalStorageManager()

    fun file(): File = File(Environment.getExternalStorageDirectory(), PATH)

    /** Uploads the backup if it changed since the last upload and an unmetered Wi-Fi network is up. Returns a line for the sync summary, or null. */
    fun uploadIfChanged(client: LorClient): String? {
        val f = file()
        if (!f.isFile) return "no backup found at $PATH: turn on WhatsApp's end-to-end encrypted backup with the 64-digit key"
        val stamp = "${f.lastModified()}:${f.length()}"
        if (stamp == prefs.whatsappUploaded) return null
        val cm = context.getSystemService(ConnectivityManager::class.java)
        val network = findUnmeteredWifi(cm) ?: return "WhatsApp backup waiting for unmetered Wi-Fi"
        val wifi = object : BackupWifi {
            override fun usable(): Boolean = inspectNetwork(cm, network)?.isUnmeteredWifi == true
            override fun open(url: URL) = network.openConnection(url, Proxy.NO_PROXY) as HttpURLConnection
        }
        client.uploadWhatsappBackup(prefs.deviceName, f, wifi)
        prefs.whatsappUploaded = stamp
        return "WhatsApp backup uploaded (${f.length() / 1_000_000} MB)"
    }

    private fun findUnmeteredWifi(cm: ConnectivityManager): Network? {
        // Pick an unmetered non-VPN Wi-Fi network directly rather than requiring the default
        // network to be Wi-Fi, so an active work VPN or Tailscale does not block LAN backups.
        @Suppress("DEPRECATION")
        val candidates = buildList {
            cm.activeNetwork?.let { add(it) }
            cm.allNetworks.forEach { if (it !in this) add(it) }
        }
        return selectUnmeteredWifi(candidates) { inspectNetwork(cm, it) }
    }

    private fun inspectNetwork(cm: ConnectivityManager, network: Network): NetworkInfo? {
        val caps = cm.getNetworkCapabilities(network) ?: return null
        return NetworkInfo(
            hasWifi = caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI),
            notVpn = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN),
            notMetered = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED),
        )
    }

    companion object {
        const val PATH = "Android/media/com.whatsapp/WhatsApp/Databases/msgstore.db.crypt15"
    }
}
