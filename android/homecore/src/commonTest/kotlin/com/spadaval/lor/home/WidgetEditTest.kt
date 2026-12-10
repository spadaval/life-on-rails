package com.spadaval.lor.home

import com.spadaval.lor.testing.assertEquals
import com.spadaval.lor.testing.assertSame
import com.spadaval.lor.testing.fail
import kotlin.test.Test

/** The widget picker's add, a widget's Resize and Remove, and its sizes (decision lor-9wlx, lor-znz1). */
class WidgetEditTest {
    private val clock = "com.google.android.deskclock/com.android.alarmclock.DigitalAppWidgetProvider"

    private fun refused(edit: () -> Any): String = try {
        edit()
        fail("not refused")
        ""
    } catch (e: LayoutError) {
        e.message!!
    }

    private fun blocks(f: LayoutFile, column: Int) = (f.current.panelAt(Cell(column, 0)) as Panel.Stack).blocks

    private val phone: LayoutFile by lazy {
        LayoutFile("default", listOf(Layout.grid("default", emptyList(), listOf(emptyList()))))
            .addWidget(Layout.HOME, 42, clock, 160)
            .addWidget(Layout.HOME, 43, "com.teslamotors.tesla/.widget.TeslaWidget", 220)
            .addWidget(Cell(2, 0), 44, "com.google.android.calendar/com.android.calendar.widget.CalendarAppWidgetProvider", 400)
    }

    @Test
    fun addWidgetGoesBeforeTheAppsBlockElseLast() {
        val grid = LayoutFile("a", listOf(Layout.grid("a", emptyList())))
        val f = grid.withCurrent(grid.current.copy(panels = grid.current.panels + Panel.Stack(Cell(3, 0), listOf(StackBlock.Clock))))
        val twice = f.addWidget(Layout.HOME, 1, "a.b/.W", 100).addWidget(Layout.HOME, 2, "a.b/.V", 120)
        assertEquals(
            listOf(StackBlock.Clock, StackBlock.Widget(1, "a.b/a.b.W", 100), StackBlock.Widget(2, "a.b/a.b.V", 120), StackBlock.Apps(emptyList())),
            blocks(twice, 1),
        )
        assertEquals(listOf(StackBlock.Clock, StackBlock.Widget(3, "a.b/a.b.W", 100)), blocks(f.addWidget(Cell(3, 0), 3, "a.b/.W", 100), 3))
        assertEquals(twice, LayoutFile.parse(twice.toJson()))
        assertEquals("widget 2 is already on home", refused { twice.addWidget(Cell(3, 0), 2, "a.b/.W", 100) })
        assertEquals(HOME_CHANGED, refused { f.addWidget(Cell(0, 0), 3, "a.b/.W", 100) })
        assertEquals(HOME_CHANGED, refused { f.addWidget(Cell(5, 0), 3, "a.b/.W", 100) })
        assertEquals("\"com.tesla\" is not package/class", refused { f.addWidget(Layout.HOME, 3, "com.tesla", 100) })
        assertEquals("a widget's height is 40 to 2000 dp, got 39", refused { f.addWidget(Layout.HOME, 3, "a.b/.W", 39) })
        assertEquals("a widget's id is a whole number from 1, got 0", refused { f.addWidget(Layout.HOME, 0, "a.b/.W", 100) })
    }

    /** LoR's Timer widget (lor-q5rj): a `timer` block, once a page, placed where a picked widget goes. */
    @Test
    fun theTimerWidgetIsAddedOnceAPageAndTakenOff() {
        val grid = LayoutFile("a", listOf(Layout.grid("a", emptyList())))
        val f = grid.withCurrent(grid.current.copy(panels = grid.current.panels + Panel.Stack(Cell(3, 0), listOf(StackBlock.Clock))))
        val home = f.addTimer(Layout.HOME)
        assertEquals(listOf(StackBlock.Clock, StackBlock.Timer, StackBlock.Apps(emptyList())), blocks(home, 1))
        assertEquals(listOf(StackBlock.Clock, StackBlock.Timer), blocks(f.addTimer(Cell(3, 0)), 3))
        assertEquals(home, LayoutFile.parse(home.toJson()))
        assertEquals(TIMER_THERE, refused { home.addTimer(Layout.HOME) })
        // Another page can have its own.
        assertEquals(listOf(StackBlock.Clock, StackBlock.Timer), blocks(home.addTimer(Cell(3, 0)), 3))
        assertEquals(HOME_CHANGED, refused { f.addTimer(Cell(0, 0)) })
        assertEquals(f, home.removeTimer(Layout.HOME))
        assertEquals("the Timer isn't on this page", refused { f.removeTimer(Layout.HOME) })
        // A page's only block stays.
        val alone = f.withCurrent(f.current.copy(panels = f.current.panels.filterNot { it.at == Cell(3, 0) } + Panel.Stack(Cell(3, 0), listOf(StackBlock.Timer))))
        assertEquals(LAST_BLOCK, refused { alone.removeTimer(Cell(3, 0)) })
    }

    @Test
    fun removeWidgetTakesOneByIdAndRefusesWhatIsntThere() {
        val gone = phone.removeWidget(43)
        assertEquals(listOf(42, 44), gone.current.widgets.map { it.id })
        assertEquals(listOf(StackBlock.Clock, StackBlock.Widget(42, clock, 160)), blocks(gone, 1).take(2))
        assertEquals(gone, LayoutFile.parse(gone.toJson()))
        assertEquals("widget 9 isn't on home", refused { phone.removeWidget(9) })
        assertEquals("widget 43 isn't on home", refused { gone.removeWidget(43) })
        // A page's only block stays: the file holds no stack without one.
        val alone = phone.withCurrent(phone.current.copy(panels = phone.current.panels + Panel.Stack(Cell(3, 0), listOf(StackBlock.Widget(9, "a.b/a.b.W", 100)))))
        assertEquals(LAST_BLOCK, refused { alone.removeWidget(9) })
        // Only the active layout's widgets are on home.
        val other = phone.copy(layouts = phone.layouts + Layout("b", listOf(Panel.Stack(Cell(0, 0), listOf(StackBlock.Widget(9, "a.b/a.b.W", 100)))), Start(Cell(0, 0))))
        assertEquals("widget 9 isn't on home", refused { other.removeWidget(9) })
    }

    @Test
    fun setWidgetHeightResizesOneByIdWithinTheFilesLimits() {
        val taller = phone.setWidgetHeight(44, 600)
        assertEquals(StackBlock.Widget(44, "com.google.android.calendar/com.android.calendar.widget.CalendarAppWidgetProvider", 600), blocks(taller, 2)[0])
        assertEquals(phone.current.widgets.filter { it.id != 44 }, taller.current.widgets.filter { it.id != 44 })
        assertEquals(taller, LayoutFile.parse(taller.toJson()))
        assertEquals(40, phone.setWidgetHeight(42, 40).current.widgets[0].height)
        assertSame("the height it has changes nothing", phone, phone.setWidgetHeight(42, 160))
        assertEquals("widget 9 isn't on home", refused { phone.setWidgetHeight(9, 100) })
        assertEquals("a widget's height is 40 to 2000 dp, got 2001", refused { phone.setWidgetHeight(42, 2001) })
        assertEquals("a widget's height is 40 to 2000 dp, got 39", refused { phone.setWidgetHeight(42, 39) })
    }

    @Test
    fun aNewWidgetIsItsProvidersMinimumHeightHeldInTheFilesLimits() {
        assertEquals(110, WidgetSize.newHeight(110.4f))
        // A provider with no minimum, or one taller than the file holds, still makes a block the file takes.
        assertEquals(40, WidgetSize.newHeight(0f))
        assertEquals(2000, WidgetSize.newHeight(2400f))
    }

    @Test
    fun aResizeRunsFromTheMinimumResizeHeightToTheSmallerOfTheMaximumAndThePanel() {
        assertEquals(60..700, WidgetSize.resizeRange(110f, 60f, 0f, 700.6f))
        assertEquals(110..700, WidgetSize.resizeRange(110f, 0f, 0f, 700f))
        assertEquals(110..700, WidgetSize.resizeRange(110f, 150f, 0f, 700f))
        assertEquals(110..300, WidgetSize.resizeRange(110f, 0f, 300f, 700f))
        assertEquals(110..700, WidgetSize.resizeRange(110f, 0f, 900f, 700f))
        // A cap below the floor leaves the floor alone, and the file's limits hold at both ends.
        assertEquals(400..400, WidgetSize.resizeRange(400f, 0f, 0f, 300f))
        assertEquals(40..2000, WidgetSize.resizeRange(10f, 0f, 0f, 2600f))
    }

    @Test
    fun aWidgetIsItsColumnsWidthUnlessItsMaximumIsNarrower() {
        assertEquals(380f, WidgetSize.width(380f, 0f))
        assertEquals(300f, WidgetSize.width(380f, 300f))
        assertEquals(380f, WidgetSize.width(380f, 500f))
    }

    @Test
    fun verticalResizeIsOfferedOnlyWhenProviderAllowsItAndHomeIsUnlocked() {
        val fixed = WidgetFacts("Dino", 110, 0, 0, 0, reconfigurable = false, resizableVertically = false)
        val resizable = WidgetFacts("Calendar", 180, 110, 0, 0, reconfigurable = false, resizableVertically = true)
        assertEquals(false, widgetCanResize(locked = false, facts = fixed))
        assertEquals(false, widgetCanResize(locked = true, facts = fixed))
        assertEquals(true, widgetCanResize(locked = false, facts = resizable))
        assertEquals(false, widgetCanResize(locked = true, facts = resizable))
    }
}
