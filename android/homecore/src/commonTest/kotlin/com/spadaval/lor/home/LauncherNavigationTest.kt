package com.spadaval.lor.home

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class LauncherNavigationTest {
    @Test
    fun oldStacksBecomePagesAndTheDrawerReturnsToItsOpener() {
        val first = Panel.Stack(Cell(5, 2), emptyList())
        val other = Panel.Stack(Cell(1, 0), emptyList())
        val layout = Layout("old", listOf(other, first), Start(first.at))
        val pages = launcherPanels(layout)
        val nav = LauncherPages()
        nav.start = first.at
        nav.update(pages)
        nav.goTo(first.at, false)
        // My Day is the page left of the first Home page (lor-3lm3).
        assertEquals(pages[1].at, nav.nextMove(Way.LEFT)?.to)
        assertNull(nav.nextMove(Way.UP))
        assertEquals(other.at, nav.nextMove(Way.RIGHT)?.to)
        nav.goTo(other.at, false)
        assertNull(nav.nextMove(Way.RIGHT))
        nav.goTo(nav.nextMove(Way.DOWN)!!.to, false)
        assertNull(nav.nextMove(Way.DOWN))
        assertEquals(other.at, nav.nextMove(Way.UP)?.to)
    }

    @Test
    fun agentAndMyDayAreTwoPagesLeftOfHome() {
        // lor-3lm3: Agent, My Day, the Home pages, in swipe order, whatever panels the file holds.
        val files = listOf(
            Layout.grid("default", emptyList()),
            // An old file with its own `t3` and `lor` panels: they name no page of their own.
            Layout("old", listOf(Panel.T3(Cell(0, 0)), Panel.Stack(Cell(1, 0), emptyList()), Panel.Lor(Cell(2, 0))), Start(Cell(1, 0))),
            // A file with neither.
            Layout("bare", listOf(Panel.Stack(Cell(0, 0), emptyList())), Start(Cell(0, 0))),
        )
        for (layout in files) {
            val pages = launcherPanels(layout)
            assertEquals(listOf("t3", "lor", "stack"), pages.take(3).map { it.type })
            assertEquals(1, pages.count { it is Panel.T3 })
            assertEquals(1, pages.count { it is Panel.Lor })
            assertEquals(pages.size, pages.map { it.at }.toSet().size)
            val nav = LauncherPages()
            val home = pages.first { it is Panel.Stack }.at
            nav.start = home
            nav.update(pages)
            nav.goTo(home, false)
            // Home, then My Day, then Agent, and nothing left of it.
            val myDay = nav.nextMove(Way.LEFT)!!.to
            assertEquals("lor", nav.panel(myDay)!!.type)
            nav.goTo(myDay, false)
            val agent = nav.nextMove(Way.LEFT)!!.to
            assertEquals("t3", nav.panel(agent)!!.type)
            assertEquals(home, nav.nextMove(Way.RIGHT)?.to)
            nav.goTo(agent, false)
            assertNull(nav.nextMove(Way.LEFT))
            assertEquals(myDay, nav.nextMove(Way.RIGHT)?.to)
            // A block's "N more" goes to its own page.
            nav.goTo(home, false)
            nav.openLor()
            assertEquals(myDay, nav.target)
            nav.arrive()
            nav.openAgent()
            assertEquals(agent, nav.target)
        }
    }

    @Test
    fun aLayoutFileIsNotRewrittenToGetBothPages() {
        // The pages come from the list, not the file: a file with one `t3` panel parses and writes as it was.
        val text = """{"version": 2, "active": "a", "layouts": [{"name": "a", "start": {"narrow": [1, 0]}, "panels": [
            {"at": [0, 0], "type": "t3"}, {"at": [1, 0], "type": "stack", "blocks": [{"type": "clock"}]}]}]}"""
        val file = LayoutFile.parse(text)
        assertEquals(listOf("t3", "stack"), file.current.panels.map { it.type })
        assertEquals(file, LayoutFile.parse(file.toJson()))
        assertEquals(listOf("t3", "lor", "stack", "drawer"), launcherPanels(file.current).map { it.type })
    }
}
