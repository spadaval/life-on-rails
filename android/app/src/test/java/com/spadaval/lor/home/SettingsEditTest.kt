package com.spadaval.lor.home

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** What Settings' edits write (lor-znz1): the lock's switch, and a tab edit over the default categories. */
class SettingsEditTest {
    private fun app(pkg: String, category: AppCategory? = null) = HomeApp(pkg.substringAfterLast('.'), pkg, "$pkg.Main", false, "$pkg/$pkg.Main#0", "0", 0L, category)

    private val apps = listOf(
        app("org.example.arcade", AppCategory.GAME), app("org.example.chess", AppCategory.GAME),
        app("com.whatsapp"), app("org.example.forum", AppCategory.SOCIAL), app("org.example.flashlight"),
    )
    private val bare = LayoutFile("default", listOf(Layout.grid("default", listOf(AppRef("com.whatsapp")))))

    @Test
    fun theLockSwitchLocksAndUnlocks() {
        val locked = SettingsEdit.Lock(true).toFileChange(apps)(bare)
        assertTrue(locked.locked)
        assertEquals("only the lock changed", bare, locked.copy(locked = false))
        assertFalse(SettingsEdit.Lock(false).toFileChange(apps)(locked).locked)
    }

    @Test
    fun aTabEditOnABareDrawerKeepsTheCategoriesShown() {
        assertEquals(listOf("Quick dial", "Social", "Games", "All"), bare.drawer.tabsFor(apps).map { it.name })
        val renamed = SettingsEdit.RenameTab("Games", "Play").toFileChange(apps)(bare)
        assertEquals(listOf("Quick dial", "Social", "Play", "All"), renamed.drawer.tabs.map { it.name })
        assertEquals("the renamed tab kept its apps", listOf("org.example.arcade", "org.example.chess"), renamed.drawer.tabs[2].apps.map { it.toString() })
        val added = SettingsEdit.NewTab("Mine").toFileChange(apps)(bare)
        assertEquals(listOf("Quick dial", "Social", "Games", "Mine", "All"), added.drawer.tabs.map { it.name })
        val deleted = SettingsEdit.DeleteTab("Social").toFileChange(apps)(bare)
        assertEquals(listOf("Quick dial", "Games", "All"), deleted.drawer.tabs.map { it.name })
        // The file's own tabs from here on: another app in a category makes no new tab.
        assertEquals(deleted.drawer.tabs, deleted.drawer.tabsFor(apps + app("org.example.mail") + app("org.example.calendar")))
        // What does not touch a tab leaves a bare drawer bare, so it goes on sorting itself.
        assertTrue(SettingsEdit.Keyboard(true).toFileChange(apps)(bare).drawer.sortsItself)
        assertTrue(SettingsEdit.Lock(true).toFileChange(apps)(bare).drawer.sortsItself)
    }

    /** lor-iwab: My Day's arrangement is written to `layout.json`, read back by a new store as a reload would, and the lock leaves it alone. */
    @get:org.junit.Rule
    val tmp = org.junit.rules.TemporaryFolder()

    @Test
    fun myDaysArrangementSurvivesAReloadAndALockedHome() {
        val file = tmp.root.resolve("layout.json")
        LayoutStore(file).write(bare.setLocked(true))
        val edit = SettingsEdit.Day { it.move(DaySection.PEOPLE, -6).hide(DaySection.RECENT, true).pinGoal("g-27", true) }
        val wrote = LayoutStore(file).edit(edit.toFileChange(apps)).getOrThrow()
        assertTrue("an edit with Undo", wrote.undo != null)
        val read = LayoutStore(file).read(null).layout.myDay
        assertEquals(DaySection.PEOPLE, read.sections.first())
        assertEquals(setOf(DaySection.RECENT), read.hidden)
        assertEquals(listOf("g-27"), read.goals)
        // A goal LoR no longer lists stays pinned through the reload: only the owner unpins it.
        assertEquals(listOf("g-27"), LayoutStore(file).read(null).layout.myDay.goals)
    }
}
