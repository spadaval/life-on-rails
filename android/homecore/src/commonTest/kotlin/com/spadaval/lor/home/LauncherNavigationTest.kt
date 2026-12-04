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
        assertEquals(pages.first().at, nav.nextMove(Way.LEFT)?.to)
        assertNull(nav.nextMove(Way.UP))
        assertEquals(other.at, nav.nextMove(Way.RIGHT)?.to)
        nav.goTo(other.at, false)
        assertNull(nav.nextMove(Way.RIGHT))
        nav.goTo(nav.nextMove(Way.DOWN)!!.to, false)
        assertNull(nav.nextMove(Way.DOWN))
        assertEquals(other.at, nav.nextMove(Way.UP)?.to)
    }
}
