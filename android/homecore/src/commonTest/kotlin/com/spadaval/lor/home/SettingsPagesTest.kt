package com.spadaval.lor.home

import com.spadaval.lor.testing.assertEquals
import kotlin.test.Test

class SettingsPagesTest {
    private val pages = SettingsPage.ALL.map { SettingsPage.found(it, it.title) }

    private fun first(q: String) = Search.run(q, pages).go?.value

    @Test
    fun titlesAreUnique() {
        assertEquals(SettingsPage.ALL.size, SettingsPage.ALL.map { it.title.lowercase() }.toSet().size)
    }

    @Test
    fun aliasesAndLettersFindTheirPage() {
        assertEquals("Wi-Fi", first("wifi"))
        assertEquals("Wi-Fi", first("wfi"))
        assertEquals("Bluetooth", first("bt"))
        assertEquals("Bluetooth", first("bluetooth"))
        assertEquals("Display", first("dark theme"))
        assertEquals("Display", first("dark"))
        assertEquals("LoR settings", first("home settings"))
        assertEquals("Do Not Disturb", first("dnd"))
    }

    /** LoR's own Settings is one app, so search has one entry for it (lor-q5rj), whichever old name is typed. */
    @Test
    fun lorHasOneEntryOfItsOwn() {
        assertEquals(listOf("LoR settings"), SettingsPage.ALL.filter { it.lor }.map { it.title })
        for (q in listOf("lor settings", "life on rails", "launcher settings", "hidden apps", "sensors")) assertEquals(q, "LoR settings", first(q))
    }

    @Test
    fun everyTitleAndAliasGoesToItsRow() {
        for (page in SettingsPage.ALL) for (q in listOf(page.title) + page.aliases) assertEquals(q, page.title, first(q))
    }
}
