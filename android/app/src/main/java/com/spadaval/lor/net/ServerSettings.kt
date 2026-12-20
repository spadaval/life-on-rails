package com.spadaval.lor.net

import java.net.InetAddress
import java.net.URI
import java.net.URL

/** A snapshot keeps the credentials and their destination together across settings changes. */
class ServerSettings(
    val baseUrl: String,
    val cfAccessClientId: String = "",
    val cfAccessClientSecret: String = "",
    val whatsappBackupUrl: String = "",
    val whatsappBackupToken: String = "",
) {
    private fun origin(value: String): URI {
        val uri = try {
            URI(value.trim()).parseServerAuthority()
        } catch (_: java.net.URISyntaxException) {
            throw IllegalArgumentException("Enter an HTTP or HTTPS server address")
        }
        require(uri.scheme in setOf("http", "https") && uri.host != null && uri.userInfo == null &&
            uri.path in setOf("", "/") && uri.query == null && uri.fragment == null) { "Enter an HTTP or HTTPS server address" }
        return uri
    }

    private fun requireSeparateHosts(base: URI, backup: URI) {
        val host = base.host.trimEnd('.')
        val backupHost = backup.host.trimEnd('.')
        val address = privateAddress(host)
        require(!host.equals(backupHost, true) && (address == null || address != privateAddress(backupHost))) {
            "Use separate hosts for LoR and WhatsApp backups"
        }
    }

    fun deviceUrl(path: String): URL {
        val server = origin(baseUrl)
        if (com.spadaval.lor.BuildConfig.NOTE_REHEARSAL) {
            require(server.scheme == "http" && server.host in setOf("127.0.0.1", "[::1]", "::1") && server.port in 1024..65535 &&
                cfAccessClientId.isEmpty() && cfAccessClientSecret.isEmpty() && whatsappBackupUrl.isEmpty() && whatsappBackupToken.isEmpty()) {
                "Use a loopback fixture address without credentials."
            }
            return URL(server.toString().trimEnd('/') + path)
        }
        require(server.scheme == "https" || (cfAccessClientId.isEmpty() && cfAccessClientSecret.isEmpty() &&
            (privateAddress(server.host) != null || server.toString().trimEnd('/') == com.spadaval.lor.data.Prefs.DEFAULT_SERVER))) {
            "Use HTTPS for the LoR address"
        }
        require(cfAccessClientId.isEmpty() == cfAccessClientSecret.isEmpty()) { "Enter both Cloudflare Service Token fields" }
        if (whatsappBackupUrl.isNotBlank()) requireSeparateHosts(server, origin(whatsappBackupUrl))
        return URL(server.toString().trimEnd('/') + path)
    }

    /**
     * Why these can't be saved as typed, in the words [deviceUrl] and [backupUrl] refuse them with;
     * null when they can. The LAN backup is checked once either of its fields is filled.
     */
    fun problem(): String? = try {
        deviceUrl("")
        if (whatsappBackupUrl.isNotBlank() || whatsappBackupToken.isNotBlank()) backupUrl()
        null
    } catch (e: IllegalArgumentException) {
        e.message ?: "Enter an HTTP or HTTPS server address"
    }

    fun backupUrl(): URL {
        require(whatsappBackupUrl.isNotBlank()) { "WhatsApp backup LAN address is not configured" }
        val backup = origin(whatsappBackupUrl)
        val address = privateAddress(backup.host)
        require(address != null) { "Use a private IP address for WhatsApp backups" }
        requireSeparateHosts(origin(baseUrl), backup)
        require(whatsappBackupToken.length >= 32) { "Enter the LAN backup token (at least 32 characters)" }
        return URL(backup.toString().trimEnd('/') + "/device/whatsapp-backup")
    }
}

/** Only numeric literals. A DNS name could resolve differently between the probe and the upload. */
private fun privateAddress(host: String): InetAddress? {
    val literal = host.removeSurrounding("[", "]")
    if (literal.contains(':')) {
        if (!literal.matches(Regex("[0-9a-fA-F:]+"))) return null
        return InetAddress.getByName(literal).takeIf { it.isLinkLocalAddress }
    }
    val parts = literal.split('.')
    if (parts.size != 4 || parts.any { it.toIntOrNull() !in 0..255 || it.toInt().toString() != it }) return null
    val ip = InetAddress.getByAddress(parts.map { it.toInt().toByte() }.toByteArray())
    return ip.takeIf { it.isSiteLocalAddress || it.isLinkLocalAddress }
}
