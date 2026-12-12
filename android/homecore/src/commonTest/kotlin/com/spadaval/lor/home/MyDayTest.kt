package com.spadaval.lor.home

import com.spadaval.lor.testing.assertEquals
import com.spadaval.lor.testing.fail
import kotlin.test.Test
import kotlin.test.assertTrue

/** My Day's arrangement in `layout.json` and the goal and habit blocks on Home (lor-iwab). */
class MyDayTest {
    private fun refused(edit: () -> Any): String = try {
        edit()
        fail("not refused")
        ""
    } catch (e: LayoutError) {
        e.message!!
    }

    private val grid = LayoutFile("default", listOf(Layout.grid("default", emptyList())))

    private fun withMyDay(json: String): String {
        val text = grid.toJson()
        return text.replaceFirst("{", "{\n  \"my_day\": $json,")
    }

    private fun blocks(f: LayoutFile, column: Int) = (f.current.panelAt(Cell(column, 0)) as Panel.Stack).blocks

    @Test
    fun theDefaultIsEverySectionInPlaceAndIsNotWritten() {
        assertEquals(DaySection.entries, MyDay().sections)
        assertEquals(DaySection.entries, MyDay().shown)
        assertTrue("my_day" !in grid.toJson())
        assertEquals(MyDay(), LayoutFile.parse(grid.toJson()).myDay)
    }

    @Test
    fun anArrangementSurvivesAWriteAndARead() {
        val day = MyDay()
            .move(DaySection.GOALS, -1)
            .hide(DaySection.PEOPLE, true)
            .pinGoal("g-4", true).pinGoal("g-9", true)
            .pinHabit("h-5", true)
        val f = grid.copy(myDay = day)
        val back = LayoutFile.parse(f.toJson())
        assertEquals(day, back.myDay)
        assertEquals(listOf(DaySection.GOALS, DaySection.NEXT, DaySection.HABITS, DaySection.RECENT, DaySection.NEEDS_YOU, DaySection.TASKS), back.myDay.shown)
        assertEquals(listOf("g-4", "g-9"), back.myDay.goals)
        // Unpinning and pinning again puts it last; pinning twice changes nothing.
        assertEquals(listOf("g-9", "g-4"), day.pinGoal("g-4", false).pinGoal("g-4", true).goals)
        assertEquals(day, day.pinHabit("h-5", true))
    }

    @Test
    fun aSectionTheFileLeavesOutTakesItsDefaultPlace() {
        // A file from before a section existed, or one an agent wrote by hand.
        val day = LayoutFile.parse(withMyDay("""{ "order": ["tasks", "goals"] }""")).myDay
        assertEquals(
            listOf(DaySection.NEXT, DaySection.TASKS, DaySection.PEOPLE, DaySection.GOALS, DaySection.HABITS, DaySection.RECENT, DaySection.NEEDS_YOU),
            day.sections,
        )
        assertEquals(DaySection.entries.size, day.sections.toSet().size)
    }

    @Test
    fun movesStopAtTheEnds() {
        val day = MyDay()
        assertEquals(day, day.move(DaySection.NEXT, -1))
        assertEquals(DaySection.NEXT, day.move(DaySection.NEXT, 99).sections.last())
        assertEquals(DaySection.PEOPLE, day.move(DaySection.PEOPLE, -99).sections.first())
    }

    @Test
    fun needsYouNeverHides() {
        assertEquals("Needs you can't be hidden", refused { MyDay().hide(DaySection.NEEDS_YOU, true) })
        assertEquals("my_day.hidden: Needs you can't be hidden", refused { LayoutFile.parse(withMyDay("""{ "hidden": ["needs-you"] }""")) })
    }

    @Test
    fun aBrokenArrangementIsNamed() {
        assertEquals(
            "my_day.order[0]: must be one of next, goals, habits, recent, needs-you, tasks, people, got \"weather\"",
            refused { LayoutFile.parse(withMyDay("""{ "order": ["weather"] }""")) },
        )
        assertEquals("my_day.order: names a section twice", refused { LayoutFile.parse(withMyDay("""{ "order": ["goals", "goals"] }""")) })
        assertEquals("my_day: unknown field \"pins\" (allowed: order, hidden, goals, habits)", refused { LayoutFile.parse(withMyDay("""{ "pins": [] }""")) })
        assertEquals("my_day.goals[0]: must be a non-empty string", refused { LayoutFile.parse(withMyDay("""{ "goals": [""] }""")) })
        assertEquals("my_day.habits: pins an id twice", refused { LayoutFile.parse(withMyDay("""{ "habits": ["a", "a"] }""")) })
        assertEquals("my_day: must be an object", refused { LayoutFile.parse(withMyDay("[]")) })
        val full = (1..MyDay.MAX_PINS).fold(MyDay()) { d, i -> d.pinGoal("g$i", true) }
        assertEquals("My Day holds at most ${MyDay.MAX_PINS} pins of a kind", refused { full.pinGoal("one more", true) })
    }

    @Test
    fun pinnedComeFirstAndAlwaysShowAndStaleOnesAreSkipped() {
        val all = listOf("a", "b", "c", "d", "e")
        assertEquals(listOf("a", "b", "c"), pinnedFirst(all, emptyList(), 3) { it })
        assertEquals(listOf("e", "a", "b"), pinnedFirst(all, listOf("e"), 3) { it })
        // More pins than the count: every pin shows.
        assertEquals(listOf("e", "d", "c", "b"), pinnedFirst(all, listOf("e", "d", "c", "b"), 3) { it })
        // An id LoR no longer lists (a finished goal) is skipped, not drawn, and takes no place.
        assertEquals(listOf("d", "a", "b"), pinnedFirst(all, listOf("gone", "d"), 3) { it })
        assertEquals(listOf("a", "b", "c"), pinnedFirst(all, listOf("gone"), 3) { it })
    }

    @Test
    fun goalAndHabitBlocksAreAddedOnceAStackAndTakenOff() {
        val f = grid.withCurrent(grid.current.copy(panels = grid.current.panels + Panel.Stack(Cell(3, 0), listOf(StackBlock.Clock))))
        val home = f.addPinned(Layout.HOME, StackBlock.Goal("g-1")).addPinned(Layout.HOME, StackBlock.Habit("h-1")).addPinned(Layout.HOME, StackBlock.Goal("g-2"))
        assertEquals(
            listOf(StackBlock.Clock, StackBlock.Goal("g-1"), StackBlock.Habit("h-1"), StackBlock.Goal("g-2"), StackBlock.Apps(emptyList())),
            blocks(home, 1),
        )
        assertEquals(home, LayoutFile.parse(home.toJson()))
        assertTrue("{ \"type\": \"goal\", \"id\": \"g-1\" }".replace(" ", "") in home.toJson().replace(Regex("\\s"), ""))
        assertEquals("this page already has that goal", refused { home.addPinned(Layout.HOME, StackBlock.Goal("g-1")) })
        // The same goal on another page is allowed.
        assertEquals(listOf(StackBlock.Clock, StackBlock.Goal("g-1")), blocks(home.addPinned(Cell(3, 0), StackBlock.Goal("g-1")), 3))
        assertEquals(listOf(StackBlock.Clock, StackBlock.Habit("h-1"), StackBlock.Goal("g-2"), StackBlock.Apps(emptyList())), blocks(home.removePinned(Layout.HOME, StackBlock.Goal("g-1")), 1))
        assertEquals("that habit isn't on this page", refused { f.removePinned(Layout.HOME, StackBlock.Habit("h-1")) })
        val alone = f.withCurrent(f.current.copy(panels = f.current.panels.filter { it.at != Cell(3, 0) } + Panel.Stack(Cell(3, 0), listOf(StackBlock.Goal("g")))))
        assertEquals(LAST_BLOCK, refused { alone.removePinned(Cell(3, 0), StackBlock.Goal("g")) })
        assertEquals(HOME_CHANGED, refused { f.addPinned(Cell(0, 0), StackBlock.Goal("g")) })
    }

    @Test
    fun aFileWithAGoalTwiceOnAPageOrWithoutAnIdIsNamed() {
        val one = grid.addPinned(Layout.HOME, StackBlock.Goal("g-1")).toJson()
        val twice = one.replace("\"id\": \"g-1\"\n", "\"id\": \"g-1\"\n            },\n            {\n              \"type\": \"goal\",\n              \"id\": \"g-1\"\n")
        assertTrue(twice != one, "the test's file has the goal twice")
        assertTrue(refused { LayoutFile.parse(twice) }.endsWith("a stack holds the goal \"g-1\" once"))
        val noId = one.replace("\"id\": \"g-1\"", "\"ids\": \"g-1\"")
        assertTrue(refused { LayoutFile.parse(noId) }.contains("unknown field \"ids\""))
    }
}
