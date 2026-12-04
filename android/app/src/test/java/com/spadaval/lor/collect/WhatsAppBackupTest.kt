package com.spadaval.lor.collect

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class WhatsAppBackupTest {
    @Test
    fun selectsUnderlyingUnmeteredWifiWhenVpnIsDefault() {
        val infos = mapOf(
            "vpn" to NetworkInfo(hasWifi = true, notVpn = false, notMetered = true),
            "cell" to NetworkInfo(hasWifi = false, notVpn = true, notMetered = false),
            "home-wifi" to NetworkInfo(hasWifi = true, notVpn = true, notMetered = true),
        )
        assertEquals("home-wifi", selectUnmeteredWifi(listOf("vpn", "cell", "home-wifi")) { infos[it] })
    }

    @Test
    fun returnsNullWhenOnlyVpnOrMeteredWifiPresent() {
        val infos = mapOf(
            "vpn" to NetworkInfo(hasWifi = true, notVpn = false, notMetered = true),
            "hotspot" to NetworkInfo(hasWifi = true, notVpn = true, notMetered = false),
        )
        assertNull(selectUnmeteredWifi(listOf("vpn", "hotspot")) { infos[it] })
    }
}
