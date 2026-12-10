package com.spadaval.lor.home

import com.spadaval.lor.testing.assertEquals
import com.spadaval.lor.testing.assertNull
import com.spadaval.lor.testing.assertSame
import com.spadaval.lor.testing.assertTrue
import com.spadaval.lor.testing.fail
import kotlin.test.Test

/** The drop edit and what a drag writes when it ends (launcher polish 4.1, lor-znz1). */
class DropTest {
    private fun ref(s: String) = AppRef.parse(s)!!

    private fun file(vararg pages: List<LayoutItem>) = LayoutFile("a", listOf(Layout.grid("a", pages[0], pages.drop(1))))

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
    private fun held(f: LayoutFile, spot: Spot) = Held(f, at(f, spot), f.itemAt(spot)!!, null, null) { _, _ -> "Folder" }

    @Test
    fun dropsMoveReorderAndMakeFolders() {
        val f = file(listOf(ref("a.a"), ref("b.b"), ref("c.c")), listOf(ref("e.e")))
        // Reorder on a page, both ways.
        assertEquals(listOf("b.b", "c.c", "a.a"), f.drop(at(f, Spot.Apps(page(0), 0)), Target.AtEnd(Place.InApps(page(0)))).file.pages[0])
        val moved = f.drop(at(f, Spot.Apps(page(0), 2)), Target.Before(Spot.Apps(page(0), 0)))
        assertEquals(listOf("c.c", "a.a", "b.b"), moved.file.pages[0])
        assertEquals(Spot.Apps(page(0), 0), moved.at)
        assertEquals(listOf("b.b", "a.a", "c.c"), f.drop(at(f, Spot.Apps(page(0), 0)), Target.Before(Spot.Apps(page(0), 2))).file.pages[0])
        // To another page and back.
        assertEquals(listOf(listOf("b.b", "c.c"), listOf("a.a", "e.e")), f.drop(at(f, Spot.Apps(page(0), 0)), Target.Before(Spot.Apps(page(1), 0))).file.pages)
        assertEquals(listOf(listOf("a.a", "b.b", "c.c", "e.e")), f.drop(at(f, Spot.Apps(page(1), 0)), Target.AtEnd(Place.InApps(page(0)))).file.pages)
        // Onto an app makes a folder there; onto a folder appends to it.
        val made = f.drop(at(f, Spot.Apps(page(0), 2)), Target.Onto(Spot.Apps(page(0), 0)), nameFor = { _, _ -> "Media" })
        assertEquals(listOf("[Media: a.a, c.c]", "b.b"), made.file.pages[0])
        assertTrue((made.file.current.home[0] as Folder).pinned)
        assertEquals(Spot.InFolder(page(0), 0, 1), made.at)
        val filled = made.file.drop(at(made.file, Spot.Apps(page(1), 0)), Target.Onto(Spot.Apps(page(0), 0))).file
        assertEquals(listOf("[Media: a.a, c.c, e.e]", "b.b"), filled.pages[0])
        // In and out of a folder, and reorder inside it.
        assertEquals(listOf("[Media: c.c, a.a]", "b.b"), made.file.drop(at(made.file, Spot.InFolder(page(0), 0, 0)), Target.AtEnd(Place.InFolder(Spot.Apps(page(0), 0)))).file.pages[0])
        val out = made.file.drop(at(made.file, Spot.InFolder(page(0), 0, 0)), Target.AtEnd(Place.InApps(page(0)))).file
        assertEquals(listOf("[Media: c.c]", "b.b", "a.a"), out.pages[0])
        assertEquals("the last app out takes the folder", listOf("b.b", "a.a", "c.c"), out.drop(at(out, Spot.InFolder(page(0), 0, 0)), Target.AtEnd(Place.InApps(page(0)))).file.pages[0])
        // A new page; Remove; a drop in place changes nothing.
        assertEquals(listOf(listOf("b.b", "c.c"), listOf("e.e"), listOf("a.a")), f.drop(at(f, Spot.Apps(page(0), 0)), Target.AtEnd(Place.NewPanel)).file.pages)
        assertEquals(listOf("a.a", "c.c"), f.drop(at(f, Spot.Apps(page(0), 1)), Target.Remove).file.pages[0])
        assertSame(f, f.drop(at(f, Spot.Apps(page(0), 1)), Target.Before(Spot.Apps(page(0), 2))).file)
        assertSame(f, f.drop(at(f, Spot.Apps(page(0), 1)), Target.Before(Spot.Apps(page(0), 1))).file)
        roundTrips(made.file)
    }

    @Test
    fun dropsRefuse() {
        val folder = Folder("F", listOf(ref("x.x")))
        val f = file(listOf(ref("a.a"), folder))
        assertEquals("folders don't nest", refused { f.drop(at(f, Spot.Apps(page(0), 1)), Target.Onto(Spot.Apps(page(0), 0))) })
        assertEquals("folders don't nest", refused { f.drop(at(f, Spot.Apps(page(0), 1)), Target.Before(Spot.InFolder(page(0), 1, 0))) })
        val fullPage = file((1..24).map { ref("p.p$it") }, listOf(ref("a.a")))
        assertEquals("this page is full (24 items)", refused { fullPage.drop(at(fullPage, Spot.Apps(page(1), 0)), Target.AtEnd(Place.InApps(page(0)))) })
        val fivePages = file(listOf(ref("a.a"), ref("b.b")), listOf(ref("c.c")), listOf(ref("d.d")), listOf(ref("e.e")), listOf(ref("f.f")))
        assertEquals("home has 5 pages already", refused { fivePages.drop(at(fivePages, Spot.Apps(page(0), 0)), Target.AtEnd(Place.NewPanel)) })
        // What home drew is no longer what the file holds there.
        val drawn = From.At(Spot.Apps(page(0), 0), ref("a.a"))
        val changed = file(listOf(ref("b.b"), ref("a.a")))
        assertEquals(HOME_CHANGED, refused { changed.drop(drawn, Target.AtEnd(Place.NewPanel)) })
    }

    @Test
    fun emptiedFoldersAndExtraPagesGoButHomeStays() {
        val f = file(listOf(ref("a.a")), listOf(ref("b.b")), listOf(Folder("F", listOf(ref("c.c")))))
        assertEquals(listOf(listOf("a.a", "b.b"), listOf("[F: c.c]")), f.drop(at(f, Spot.Apps(page(1), 0)), Target.AtEnd(Place.InApps(page(0)))).file.pages)
        val held = f.drop(at(f, Spot.Apps(page(1), 0)), Target.AtEnd(Place.InApps(page(0))), strip = false).file
        assertEquals("a drag keeps the page under the finger", listOf(listOf("a.a", "b.b"), emptyList(), listOf("[F: c.c]")), held.pages)
        assertEquals(listOf(listOf("a.a", "c.c"), listOf("b.b")), f.drop(at(f, Spot.InFolder(page(2), 0, 0)), Target.AtEnd(Place.InApps(page(0)))).file.pages)
    }

    @Test
    fun aDragIsOneWriteOfWhereItEnded() {
        val original = file(listOf(ref("a.a"), ref("b.b"), ref("c.c")), listOf(ref("d.d")))
        // Held, a.a steps past b.b, then is let go on c.c: one file, with both moves.
        val h = held(original, Spot.Apps(page(0), 0))
        h.step(Target.Before(Spot.Apps(page(0), 2)))
        assertEquals(listOf("b.b", "a.a", "c.c"), h.work.pages[0])
        assertEquals(Spot.Apps(page(0), 1), h.spot)
        assertSame("the file home read is untouched until the drop", original, h.original)
        val d = settleDrop(h, Target.Onto(Spot.Apps(page(0), 2)))
        assertEquals(listOf(listOf("b.b", "[Folder: c.c, a.a]"), listOf("d.d")), d.file.pages)
        assertEquals("Folder made.", d.said)
        assertNull(d.refused)
        // The write lands over the file home read, and refuses one that changed meanwhile.
        assertEquals(d.file, landOver(original, h.original, d.file))
        assertEquals(HOME_CHANGED, refused { landOver(original.hide("d.d"), h.original, d.file) })
        roundTrips(d.file)
    }

    @Test
    fun aDropNowhereKeepsTheStepsAndARefusedOneSaysWhy() {
        val original = file(listOf(ref("a.a"), ref("b.b")), listOf(Folder("F", listOf(ref("x.x")))))
        val h = held(original, Spot.Apps(page(0), 0))
        h.step(Target.AtEnd(Place.InApps(page(0))))
        val nowhere = settleDrop(h, null)
        assertEquals(listOf("b.b", "a.a"), nowhere.file.pages[0])
        assertEquals("Moved.", nowhere.said)
        assertEquals(Spot.Apps(page(0), 1), nowhere.at)
        // A folder can't go onto an app: the item stays where the working copy has it.
        val f = held(original, Spot.Apps(page(1), 0))
        assertTrue(!f.takes(Target.Onto(Spot.Apps(page(0), 0))))
        val no = settleDrop(f, Target.Onto(Spot.Apps(page(0), 0)))
        assertEquals("folders don't nest", no.refused)
        assertEquals(original, no.file)
        assertEquals("Removed from home.", settleDrop(held(original, Spot.Apps(page(0), 0)), Target.Remove).said)
        assertEquals("Added to F.", settleDrop(held(original, Spot.Apps(page(0), 0)), Target.Onto(Spot.Apps(page(1), 0))).said)
    }

    @Test
    fun aPageADragMadeAndLeftGoesAtTheDrop() {
        val original = file(listOf(ref("a.a"), ref("b.b")), listOf(ref("c.c")))
        // Held, a.a steps onto a new page, then back onto home; working copies keep empty pages.
        val h = held(original, Spot.Apps(page(0), 0))
        h.step(Target.AtEnd(Place.NewPanel))
        assertEquals(listOf(listOf("b.b"), listOf("c.c"), listOf("a.a")), h.work.pages)
        h.step(Target.AtEnd(Place.InApps(page(0))))
        assertEquals(listOf(listOf("b.b", "a.a"), listOf("c.c"), emptyList()), h.work.pages)
        val d = settleDrop(h, Target.AtEnd(Place.InApps(page(0))))
        assertEquals(original.current.panels.map { it.at }, d.file.current.panels.map { it.at })
        assertEquals(listOf(listOf("b.b", "a.a"), listOf("c.c")), d.file.pages)
        // Emptying an extra page by dragging its only app away takes the page out.
        val last = held(original, Spot.Apps(page(1), 0))
        val gone = settleDrop(last, Target.AtEnd(Place.InApps(page(0))))
        assertEquals(listOf(listOf("a.a", "b.b", "c.c")), gone.file.pages)
    }

    @Test
    fun aDragShowsANewPageWhileTheRowHasRoom() {
        val two = file(listOf(ref("a.a")), listOf(ref("b.b")))
        assertEquals(Cell(3, 0), heldPanel(two.current)!!.at)
        assertEquals(Place.NewPanel, two.current.zones(listOf(DropMark.Area(Space.Apps(BlockAt(Cell(3, 0), 0)), Bounds(0f, 0f, 1f, 1f)))).map { (it as Zone.Area).place }.single())
        val emptyLast = file(listOf(ref("a.a")), emptyList())
        assertNull("an empty last page takes the drop itself", heldPanel(emptyLast.current))
        val five = file(listOf(ref("a.a")), listOf(ref("c.c")), listOf(ref("d.d")), listOf(ref("e.e")), listOf(ref("f.f")))
        assertNull(heldPanel(five.current))
    }

    @Test
    fun theEmptyPageADragOffersIsTheLastHomePage() {
        val f = file(listOf(ref("a.a")), listOf(ref("b.b")))
        val extra = heldPanel(f.current)!!
        val pages = launcherPanels(f.current, extra)
        // Agent, My Day, the two pages, the offered one, the drawer: where the drop's new page will be.
        assertEquals(listOf("t3", "lor", "stack", "stack", "stack", "drawer"), pages.map { it.type })
        assertSame(extra, pages[4])
        val dropped = f.drop(at(f, Spot.Apps(page(0), 0)), Target.AtEnd(Place.NewPanel))
        assertEquals("the page the drop makes is the cell that was offered", extra.at, (dropped.at as Spot.Apps).at.cell)
        assertEquals(launcherPanels(f.current, extra).map { it.at }, launcherPanels(dropped.file.current).map { it.at })
    }
}
