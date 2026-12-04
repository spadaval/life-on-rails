package com.spadaval.lor.home

import com.spadaval.lor.testing.assertEquals
import com.spadaval.lor.testing.assertSame
import com.spadaval.lor.testing.assertTrue
import com.spadaval.lor.testing.fail
import kotlin.test.Test

/** The `widget` block, its edits by id and the sweep of ids no layout names (lor-vtmn, decision lor-9wlx). */
class WidgetTest {
    private fun ref(s: String) = AppRef.parse(s)!!

    private fun refused(edit: () -> Any): String = try {
        edit()
        fail("not refused")
        ""
    } catch (e: LayoutError) {
        e.message!!
    }

    private fun error(text: String) = refused { LayoutFile.parse(text) }

    private val clockProvider = "com.google.android.deskclock/com.android.alarmclock.DigitalAppWidgetProvider"

    /** A layout "a": a t3 panel at [0, 0], and a stack at [1, 0] of a clock and [block]. */
    private fun second(block: String) =
        """{"version": 2, "active": "a", "layouts": [{"name": "a", "start": {"narrow": [1, 0]}, "panels": [
            {"at": [0, 0], "type": "t3"}, {"at": [1, 0], "type": "stack", "blocks": [{"type": "clock"}, $block]}]}]}"""

    private fun widget(fields: String) = second("""{"type": "widget", $fields}""")

    private fun blocks(f: LayoutFile, column: Int, row: Int = 0) = (f.current.panelAt(Cell(column, row)) as Panel.Stack).blocks

    @Test
    fun aWidgetBlockParses() {
        val f = LayoutFile.parse(widget(""""id": 42, "provider": "$clockProvider", "height": 160"""))
        assertEquals(StackBlock.Widget(42, clockProvider, 160), blocks(f, 1)[1])
        assertEquals(listOf(StackBlock.Widget(42, clockProvider, 160)), f.current.widgets)
        // package/.Short expands as AppRef does; the limits are taken.
        val short = LayoutFile.parse(widget(""""id": 1, "provider": "org.example/.Clock", "height": 40"""))
        assertEquals(StackBlock.Widget(1, "org.example/org.example.Clock", 40), blocks(short, 1)[1])
        assertEquals(2000, (blocks(LayoutFile.parse(widget(""""id": 2147483647, "provider": "a.b/C${'$'}D", "height": 2000""")), 1)[1] as StackBlock.Widget).height)
    }

    @Test
    fun eachWrongFormOfAWidgetIsAnErrorNamingItsPlace() {
        val at = "layouts[0].panels[1].blocks[1]"
        val p = """"provider": "a.b/.W""""
        // Missing fields.
        assertEquals("$at.id: must be a whole number from 1", error(widget("""$p, "height": 100""")))
        assertEquals("$at.provider: must be a string", error(widget(""""id": 1, "height": 100""")))
        assertEquals("$at.height: must be a whole number from 40 to 2000", error(widget(""""id": 1, $p""")))
        // An unknown field.
        assertEquals("$at: unknown field \"width\" (allowed: type, id, provider, height)", error(widget(""""id": 1, $p, "height": 100, "width": 200""")))
        // id
        for (bad in listOf("0", "-1", "1.5", "\"42\"", "2147483648", "null", "true")) {
            assertEquals(bad, "$at.id: must be a whole number from 1", error(widget(""""id": $bad, $p, "height": 100""")))
        }
        // provider
        assertEquals("$at.provider: \"com.tesla\" is not package/class", error(widget(""""id": 1, "provider": "com.tesla", "height": 100""")))
        for (bad in listOf("Tesla", "com.tesla/", "com.tesla/a b", "/com.tesla.W")) {
            assertEquals(bad, "$at.provider: \"$bad\" is not package/class", error(widget(""""id": 1, "provider": "$bad", "height": 100""")))
        }
        assertEquals("$at.provider: must be a string", error(widget(""""id": 1, "provider": 42, "height": 100""")))
        // height
        for (bad in listOf("39", "2001", "0", "160.5", "\"160\"", "null")) {
            assertEquals(bad, "$at.height: must be a whole number from 40 to 2000", error(widget(""""id": 1, $p, "height": $bad""")))
        }
    }

    @Test
    fun anIdUsedTwiceInOneLayoutNamesBothPlaces() {
        fun w(id: Int) = """{"type": "widget", "id": $id, "provider": "a.b/.W", "height": 100}"""
        val twoStacks = """{"version": 2, "active": "a", "layouts": [{"name": "a", "start": {"narrow": [0, 0]}, "panels": [
            {"at": [0, 0], "type": "t3"},
            {"at": [1, 0], "type": "stack", "blocks": [{"type": "clock"}, ${w(42)}]},
            {"at": [2, 0], "type": "stack", "blocks": [${w(42)}, {"type": "today"}]}]}]}"""
        assertEquals("layouts[0].panels[2].blocks[0].id: 42 is taken by panels[1].blocks[1]", error(twoStacks))
        assertEquals("layouts[0].panels[1].blocks[2].id: 7 is taken by panels[1].blocks[1]", error(second("${w(7)}, ${w(7)}")))
        // The same id in two layouts is two layouts' business, not an error.
        val layout = { name: String -> """{"name": "$name", "start": {"narrow": [0, 0]}, "panels": [{"at": [0, 0], "type": "stack", "blocks": [${w(5)}]}]}""" }
        val f = LayoutFile.parse("""{"version": 2, "active": "a", "layouts": [${layout("a")}, ${layout("b")}]}""")
        assertEquals(5, f.layouts[1].widgets.single().id)
    }

    @Test
    fun aStackHoldsSeveralWidgetsButOneOfEachOtherType() {
        fun w(id: Int) = """{"type": "widget", "id": $id, "provider": "a.b/.W", "height": 100}"""
        val f = LayoutFile.parse(second("${w(1)}, ${w(2)}, {\"type\": \"apps\"}, ${w(3)}"))
        assertEquals(listOf(1, 2, 3), f.current.widgets.map { it.id })
        val at = "layouts[0].panels[1].blocks"
        assertEquals("$at[2]: a stack holds one \"clock\" block", error(second("""${w(1)}, {"type": "clock"}""")))
        assertEquals("$at[3]: a stack holds one \"apps\" block", error(second("""{"type": "apps"}, ${w(1)}, {"type": "apps"}""")))
        assertEquals("$at[3]: a stack holds one \"today\" block", error(second("""{"type": "today"}, ${w(1)}, {"type": "today"}""")))
    }

    /** The default grid with two widgets in home's stack and one in the page to its right, as the phone writes it. */
    private val phone: LayoutFile by lazy {
        val grid = Layout.grid("default", listOf(ref("com.whatsapp")), listOf(listOf(ref("org.example"))))
        val panels = grid.panels.map { panel ->
            if (panel !is Panel.Stack) panel else {
                val widgets = if (panel.at == Layout.HOME) listOf(
                    StackBlock.Widget(42, clockProvider, 160),
                    StackBlock.Widget(43, "com.teslamotors.tesla/com.teslamotors.tesla.widget.TeslaWidget", 220),
                ) else listOf(StackBlock.Widget(44, "com.google.android.calendar/com.android.calendar.widget.CalendarAppWidgetProvider", 400))
                panel.copy(blocks = widgets + panel.blocks)
            }
        }
        LayoutFile("default", listOf(grid.copy(panels = panels)))
    }

    @Test
    fun theSweepDeletesOnlyIdsNoLayoutOfAnyParsedFileNames() {
        val b = Layout("b", listOf(Panel.Stack(Cell(0, 0), listOf(StackBlock.Widget(50, "a.b/a.b.W", 100)))), Start(Cell(0, 0)))
        val file = phone.copy(layouts = phone.layouts + b)
        // 42, 43, 44 in the active layout; 50 in layout b, which isn't active.
        assertEquals(listOf(7, 8), widgetIdsToDelete(listOf(7, 42, 43, 44, 50, 8), listOf(file)))
        // An id only layout.good.json names is kept.
        val good = file.copy(layouts = listOf(Layout("default", listOf(Panel.Stack(Cell(0, 0), listOf(StackBlock.Widget(7, "a.b/a.b.W", 100)))), Start(Cell(0, 0)))))
        assertEquals(listOf(8), widgetIdsToDelete(listOf(7, 42, 8), listOf(file, good)))
        // With no parsed file, nothing is deleted.
        assertEquals(emptyList<Int>(), widgetIdsToDelete(listOf(7, 42, 8), emptyList()))
        assertEquals(emptyList<Int>(), widgetIdsToDelete(emptyList(), listOf(file)))
    }

}
