package com.spadaval.lor.home

import com.spadaval.lor.testing.assertEquals
import com.spadaval.lor.testing.assertNull
import com.spadaval.lor.testing.assertSame
import com.spadaval.lor.testing.assertTrue
import kotlin.test.Test

/** The drawer's default category tabs (lor-znz1). */
class CategoriesTest {
    private fun app(pkg: String, category: AppCategory? = null, work: Boolean = false, cls: String = "$pkg.Main") =
        HomeApp(pkg.substringAfterLast('.'), pkg, cls, work, "$pkg/$cls#$work", if (work) "10" else "0", 0L, category)

    private val installed = listOf(
        app("org.example.arcade", AppCategory.GAME), app("org.example.chess", AppCategory.GAME),
        app("com.whatsapp"), app("org.example.forum", AppCategory.SOCIAL), app("org.example.forum", AppCategory.SOCIAL, work = true),
        app("com.google.android.gm"), app("org.example.sheets", AppCategory.PRODUCTIVITY),
        app("org.example.tunes", AppCategory.AUDIO), app("org.example.films", AppCategory.VIDEO), app("org.example.daily", AppCategory.NEWS),
        // One app alone makes no tab, and nothing claims the last two.
        app("org.example.bank"), app("org.example.flashlight"), app("org.example.reader9", AppCategory.ACCESSIBILITY),
    )

    @Test
    fun androidsCategoriesAreReadByNumber() {
        assertEquals(AppCategory.GAME, AppCategory.of(0))
        assertEquals(AppCategory.PRODUCTIVITY, AppCategory.of(7))
        assertNull("CATEGORY_UNDEFINED", AppCategory.of(-1))
        assertNull("a category newer than this table", AppCategory.of(42))
    }

    @Test
    fun aDeclaredCategoryWinsElseThePackageNameSays() {
        assertEquals(Bucket.GAMES, bucketOf("com.whatsapp", AppCategory.GAME))
        assertEquals(Bucket.MEDIA, bucketOf("org.example.x", AppCategory.IMAGE))
        assertEquals(Bucket.TRAVEL, bucketOf("org.example.x", AppCategory.MAPS))
        assertEquals(Bucket.SOCIAL, bucketOf("com.whatsapp", null))
        assertEquals("a package under a known one", Bucket.SOCIAL, bucketOf("com.facebook.orca", null))
        assertEquals("not a longer name that only starts the same", null, bucketOf("com.whatsappx", null))
        assertEquals(Bucket.MONEY, bucketOf("org.example.bank", null))
        assertEquals(Bucket.WORK, bucketOf("com.Slack", null))
        assertEquals("accessibility has no tab; the name may place it", Bucket.MEDIA, bucketOf("org.example.reader", AppCategory.ACCESSIBILITY))
        assertNull(bucketOf("org.example.flashlight", null))
    }

    @Test
    fun theDefaultTabsRunQuickDialThenBucketsThenAll() {
        val tabs = defaultTabs(installed)
        assertEquals(listOf("Quick dial", "Social", "Work", "Media", "Games", "All"), tabs.map { it.name })
        assertEquals(listOf(TabKind.QUICK, TabKind.LIST, TabKind.LIST, TabKind.LIST, TabKind.LIST, TabKind.ALL), tabs.map { it.kind })
        assertEquals(listOf("chat", "brief", "play", "star"), tabs.filter { it.kind == TabKind.LIST }.map { it.icon })
        // A package is listed once a profile, and its work twin beside it.
        assertEquals(listOf("com.whatsapp", "org.example.forum", "work:org.example.forum"), tabs[1].apps.map { it.toString() })
        assertEquals(3, tabs[1].shown(installed) { it.id }.size)
        assertTrue("one bank is no Money tab", tabs.none { it.name == "Money" })
        // What is written is a drawer the parser takes: quick first, All last, no app named twice.
        val file = LayoutFile("a", listOf(Layout.grid("a", emptyList())), drawer = Drawer(tabs))
        assertEquals(file, LayoutFile.parse(file.toJson()))
    }

    @Test
    fun twoActivitiesOfOnePackageShareItsRef() {
        val two = listOf(app("org.example.arcade", AppCategory.GAME, cls = "org.example.arcade.A"), app("org.example.arcade", AppCategory.GAME, cls = "org.example.arcade.B"))
        assertEquals("one package is one app toward the least a tab needs", listOf("Quick dial", "All"), defaultTabs(two).map { it.name })
        assertEquals(Drawer.DEFAULT_TABS, defaultTabs(emptyList()))
    }

    @Test
    fun aDrawerWithTabsOfItsOwnKeepsThemAndABareOneSortsItself() {
        val bare = LayoutFile("a", listOf(Layout.grid("a", emptyList())))
        assertTrue(bare.drawer.sortsItself)
        assertEquals(defaultTabs(installed), bare.drawer.tabsFor(installed))
        val mine = bare.newTab("Mine")
        assertEquals(listOf("Quick dial", "Mine", "All"), mine.drawer.tabsFor(installed).map { it.name })
        assertSame("a file with its own tabs is left as it is", mine, mine.withShownTabs(installed))
        // An old file that spells the two defaults out is still bare.
        val spelled = LayoutFile.parse(
            """{"version": 2, "active": "a", "drawer": {"tabs": [{"name": "Quick dial", "icon": "bolt", "kind": "quick"}, {"name": "All", "icon": "all", "kind": "all"}]},
                "layouts": [{"name": "a", "start": {"narrow": [0, 0]}, "panels": [{"at": [0, 0], "type": "stack", "blocks": [{"type": "apps", "items": []}]}]}]}""",
        )
        assertTrue(spelled.drawer.sortsItself)
    }

    @Test
    fun theFirstHandEditStartsFromTheTabsDrawn() {
        val bare = LayoutFile("a", listOf(Layout.grid("a", emptyList()))).hide("org.example.chess")
        val shown = bare.withShownTabs(installed)
        // A hidden app is in no written tab, so Games (one app left) isn't one.
        assertEquals(listOf("Quick dial", "Social", "Work", "Media", "All"), shown.drawer.tabs.map { it.name })
        val renamed = shown.renameTab("Media", "Watch")
        assertEquals(listOf("Quick dial", "Social", "Work", "Watch", "All"), renamed.drawer.tabs.map { it.name })
        assertEquals("now the file's own, whatever is installed later", renamed.drawer.tabs, renamed.drawer.tabsFor(installed + app("org.example.pinball", AppCategory.GAME)))
        // Move to tab… from an app's menu lands in a tab that was only drawn until then.
        val gm = installed.first { it.packageName == "com.google.android.gm" }
        val moved = bare.withShownTabs(installed).moveToTab(gm.id, AppRef(gm.packageName), "Social", installed.map { it.id })
        assertEquals(listOf("com.whatsapp", "org.example.forum", "work:org.example.forum", "com.google.android.gm"), moved.drawer.tabs[1].apps.map { it.toString() })
        assertEquals(moved, LayoutFile.parse(moved.toJson()))
    }
}
