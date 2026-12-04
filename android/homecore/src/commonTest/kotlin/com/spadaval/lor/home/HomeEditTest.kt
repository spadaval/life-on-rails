package com.spadaval.lor.home

import com.spadaval.lor.testing.assertEquals
import com.spadaval.lor.testing.assertFalse
import com.spadaval.lor.testing.assertNull
import com.spadaval.lor.testing.assertSame
import com.spadaval.lor.testing.assertTrue
import com.spadaval.lor.testing.fail
import kotlin.test.Test

/** Pages, covers, edits by place and the drop edit (launcher polish 4.1). */
class HomeEditTest {
    private fun ref(s: String) = AppRef.parse(s)!!
    private fun app(s: String) = ref(s).let { AppId(it.packageName, it.className ?: "${it.packageName}.Main", it.work) }

    private fun file(vararg pages: List<LayoutItem>) = LayoutFile(
        "a",
        listOf(Layout.grid("a", pages[0], pages.drop(1))),
    )

    private fun refused(edit: () -> Any): String = try {
        edit()
        fail("not refused")
        ""
    } catch (e: LayoutError) {
        e.message!!
    }

    private fun roundTrips(f: LayoutFile) = assertEquals(f, LayoutFile.parse(f.toJson()))
    private fun at(f: LayoutFile, spot: Spot) = From.At(spot, f.itemAt(spot)!!)
    private val LayoutFile.pages get() = current.allPages.map { p -> p.map { (it as? Folder)?.let { f -> "[${f.name}: ${f.apps.joinToString()}]" } ?: it.toString() } }

    @Test
    fun pagesAndCoverParseRefuseAndRoundTrip() {
        // Version 1's pages are stacks of apps to home's right (lor-euec).
        val text = """{"version": 2, "active": "a", "layouts": [{"name": "a", "start": {"narrow": [1, 0]}, "panels": [
            {"at": [1, 0], "type": "stack", "blocks": [{"type": "clock"}, {"type": "apps", "items": ["a.a"]}]},
            {"at": [2, 0], "type": "stack", "blocks": [{"type": "apps", "items": ["b.b", {"folder": "F", "apps": ["c.c", "d.d/.X"], "cover": "d.d/d.d.X"}]}]},
            {"at": [3, 0], "type": "stack", "blocks": [{"type": "apps"}]}]}]}"""
        val f = LayoutFile.parse(text)
        assertEquals(listOf(listOf("a.a"), listOf("b.b", "[F: c.c, d.d/d.d.X]"), emptyList()), f.pages)
        assertEquals(AppRef("d.d", "d.d.X"), (f.current.items(page(1))!![1] as Folder).cover)
        roundTrips(f)
        fun stack(at: Int, items: String) = """{"at": [$at, 0], "type": "stack", "blocks": [{"type": "apps", "items": [$items]}]}"""
        fun bad(panels: String) = refused { LayoutFile.parse("""{"version": 2, "active": "a", "layouts": [{"name": "a", "start": {"narrow": [0, 0]}, "panels": [$panels]}]}""") }
        assertEquals("layouts[0].panels: row 0 holds 6 stacks with an apps block, at most 5", bad((0..5).joinToString { stack(it, "") }))
        val many = (1..25).joinToString { "\"p.p$it\"" }
        assertEquals("layouts[0].panels[1].blocks[0].items: at most 24 items, got 25", bad(stack(0, "") + ", " + stack(1, many)))
        assertEquals("layouts[0].panels[0].blocks[0]: unknown field \"home\" (allowed: type, items)",
            bad("""{"at": [0, 0], "type": "stack", "blocks": [{"type": "apps", "home": []}]}"""))
        assertEquals("layouts[0].panels[0].blocks[0].items[0].cover: \"x.x\" is not one of the folder's apps", bad(stack(0, """{"folder": "F", "apps": ["c.c"], "cover": "x.x"}""")))
        val plain = file(listOf(ref("a.a"), Folder("F", listOf(ref("b.b")))))
        assertFalse("neither field is written when unset", plain.toJson().contains("pages") || plain.toJson().contains("cover"))
    }



    @Test
    fun foldersAreEditedByPlace() {
        // R4: two folders with one name.
        val f = file(listOf(Folder("Google", listOf(ref("a.a"), ref("b.b"))), Folder("Google", listOf(ref("c.c"), ref("d.d")))))
        val e = f.removeAt(at(f, Spot.InFolder(page(0), 1, 0)))
        assertEquals(listOf(listOf("[Google: a.a, b.b]", "[Google: d.d]")), e.pages)
        assertFalse((e.current.home[0] as Folder).pinned)
        assertTrue((e.current.home[1] as Folder).pinned)
    }


    @Test
    fun theTabCarryKeepsAPackagesOtherActivities() {
        val a = AppId("p.p", "p.p.A")
        val b = AppId("p.p", "p.p.B")
        val tabs = listOf(Drawer.DEFAULT_TABS[0], DrawerTab("Mine", "star", apps = listOf(ref("p.p"))), DrawerTab("Work", "brief"), Drawer.DEFAULT_TABS[1])
        val f = LayoutFile("a", listOf(Layout.grid("a", emptyList())), drawer = Drawer(tabs))
        val moved = f.moveToTab(a, AppRef("p.p", "p.p.A"), "Work", listOf(a, b))
        assertEquals(listOf(AppRef("p.p", "p.p.B")), moved.drawer.tabs.first { it.name == "Mine" }.apps)
        assertEquals("Work", moved.drawer.tabOf(a)?.name)
        assertEquals("Mine", moved.drawer.tabOf(b)?.name)
        roundTrips(moved)
    }




    /** lor-v692 (finding lor-i4al): a page goes when an edit empties or made it, not when it was already empty. */

    /** The drop in HomeScreen.kt strips against the file the drag began on (`h.original`). */

    @Test
    fun coversFollowTheirApp() {
        val f = file(listOf(Folder("F", listOf(ref("a.a"), ref("b.b")))))
        val folder = at(f, Spot.Apps(page(0), 0))
        val covered = f.setCover(folder, ref("b.b"))
        assertEquals(ref("b.b"), (covered.current.home[0] as Folder).cover)
        assertTrue((covered.current.home[0] as Folder).pinned)
        assertEquals("\"z.z\" isn't in F", refused { f.setCover(folder, ref("z.z")) })
        assertNull((covered.removeAt(at(covered, Spot.InFolder(page(0), 0, 1))).current.home[0] as Folder).cover)
        assertNull((covered.hide("b.b").current.home[0] as Folder).cover)
        assertEquals(ref("b.b"), (covered.hide("a.a").current.home[0] as Folder).cover)
        assertEquals("Work", (covered.renameFolder(at(covered, Spot.Apps(page(0), 0)), " Work ").current.home[0] as Folder).name)
        assertEquals("a folder needs a name", refused { f.renameFolder(folder, " ") })
        roundTrips(covered)
    }

    @Test
    fun addToHomeFillsPagesThenMakesOne() {
        var f = file((1..24).map { ref("p.p$it") })
        f = f.addToHome(app("a.a"), ref("a.a"))
        assertEquals(listOf("a.a"), f.pages[1])
        f = file((1..24).map { ref("p.p$it") }, (1..24).map { ref("q.q$it") }, emptyList())
        assertEquals("the first page with room", listOf("b.b"), f.addToHome(app("b.b"), ref("b.b")).pages[2])
        val full = file(*(0..4).map { p -> (1..24).map { ref("p$p.p$it") } }.toTypedArray())
        assertEquals("home is full (5 pages of 24)", refused { full.addToHome(app("a.a"), ref("a.a")) })
    }




    @Test
    fun theOpenFoldersPlusAddsAppsAndMovesThemFromElsewhereOnHome() {
        // lor-gnk0. Page 0: x.x, [F: a.a], [G: b.b, c.c]; page 1: d.d.
        val f = file(
            listOf(ref("x.x"), Folder("F", listOf(ref("a.a"))), Folder("G", listOf(ref("b.b"), ref("c.c")))),
            listOf(ref("d.d")),
        )
        val folder = at(f, Spot.Apps(page(0), 1))
        // A new app goes last; the folder stays where it is and is pinned.
        val one = f.addToFolder(folder, listOf(app("e.e") to ref("e.e")))
        assertEquals(listOf(listOf("x.x", "[F: a.a, e.e]", "[G: b.b, c.c]"), listOf("d.d")), one.file.pages)
        assertEquals(Spot.Apps(page(0), 1), one.at)
        assertTrue((one.file.current.home[1] as Folder).pinned)
        // From elsewhere on home they move, in the order picked: an app ahead of it moves the folder up,
        // an extra page emptied goes, another folder keeps the rest.
        val many = f.addToFolder(folder, listOf(app("d.d") to ref("d.d"), app("x.x") to ref("x.x"), app("b.b") to ref("b.b")))
        assertEquals(listOf(listOf("[F: a.a, d.d, x.x, b.b]", "[G: c.c]")), many.file.pages)
        assertEquals(Spot.Apps(page(0), 0), many.at)
        assertEquals(many.file.current.home[0], many.file.itemAt(many.at!!))
        // A folder emptied by it goes.
        val g = f.addToFolder(folder, listOf(app("b.b") to ref("b.b"), app("c.c") to ref("c.c")))
        assertEquals(listOf(listOf("x.x", "[F: a.a, b.b, c.c]"), listOf("d.d")), g.file.pages)
        roundTrips(many.file)
        // Refusals: an app it holds, nothing picked, a folder that changed, not a folder.
        assertEquals("it's already in F", refused { f.addToFolder(folder, listOf(app("a.a") to ref("a.a"))) })
        assertEquals("no apps were picked", refused { f.addToFolder(folder, emptyList()) })
        assertEquals(HOME_CHANGED, refused { one.file.addToFolder(folder, listOf(app("z.z") to ref("z.z"))) })
        assertEquals("that isn't a folder", refused { f.addToFolder(at(f, Spot.Apps(page(0), 0)), listOf(app("z.z") to ref("z.z"))) })
    }

    @Test
    fun renamingInPlaceWritesTheTrimmedName() {
        // lor-gnk0: the open folder's name field writes through renameFolder; blank is refused.
        val f = file(listOf(Folder("F", listOf(ref("a.a"), ref("b.b")))))
        val folder = at(f, Spot.Apps(page(0), 0))
        val renamed = f.renameFolder(folder, "  Travel ")
        assertEquals("Travel", (renamed.current.home[0] as Folder).name)
        assertTrue((renamed.current.home[0] as Folder).pinned)
        assertEquals(listOf(ref("a.a"), ref("b.b")), (renamed.current.home[0] as Folder).apps)
        assertEquals("a folder needs a name", refused { f.renameFolder(folder, "") })
        // Renaming again from the name drawn before the first landed refuses rather than renaming the wrong thing.
        assertEquals(HOME_CHANGED, refused { renamed.renameFolder(folder, "Trips") })
    }

    @Test
    fun addToHomeMovesAnAppOutOfItsFolder() {
        // lor-83uq: YouTube Music in "Google" on home; the menu's Add to home puts it at the end of the first page with room.
        val f = file(listOf(ref("a.a"), Folder("Google", listOf(ref("g.g"), ref("y.y"), ref("m.m")), cover = ref("y.y"))))
        val added = f.addToHome(app("y.y"), ref("y.y"))
        assertEquals(listOf(listOf("a.a", "[Google: g.g, m.m]", "y.y")), added.pages)
        val google = added.current.home[1] as Folder
        assertTrue("an edited folder is pinned", google.pinned)
        assertNull("its cover went with it", google.cover)
        assertEquals(Places(home = true, folder = null), added.placesOf(app("y.y")))
        roundTrips(added)
        // An app on home itself still refuses, even when a folder also holds it.
        val twice = file(listOf(ref("y.y"), Folder("Google", listOf(ref("g.g"), ref("y.y")))))
        assertEquals("it's already on home", refused { twice.addToHome(app("y.y"), ref("y.y")) })
        assertNull(twice.folderSpotOf(app("y.y")))
    }

    @Test
    fun aFolderThatAddToHomeEmptiesGoes() {
        // The last app out of a folder on an extra page: the folder goes, and the page with it.
        val f = file(listOf(ref("a.a")), listOf(Folder("Solo", listOf(ref("y.y")))))
        val added = f.addToHome(app("y.y"), ref("y.y"))
        assertEquals(listOf(listOf("a.a", "y.y")), added.pages)
        // A folder on the first page that empties goes too, and the app takes its page's end.
        val g = file(listOf(Folder("Solo", listOf(ref("y.y"))), ref("b.b")))
        assertEquals(listOf(listOf("b.b", "y.y")), g.addToHome(app("y.y"), ref("y.y")).pages)
    }


}
