package com.spadaval.lor.home

import com.spadaval.lor.testing.assertEquals
import kotlin.test.Test

/** What home's grid shows while it loads, when the list comes back empty, and when home is empty (launcher polish 3.2). */
class HomeBodyTest {
    private val file = LayoutFile("default", listOf(Layout.grid("default", listOf(AppRef("com.whatsapp")))))

    @Test
    fun onlyDraggingDownOnAHomePageOpensTheShade() {
        val pages = launcherPanels(Layout.grid("default", emptyList()))
        val down = Way.ofSwipe(4f, 80f)!!
        for (panel in pages) assertEquals(panel is Panel.Stack, opensShade(panel, down))
        val home = pages.first { it is Panel.Stack }
        for (way in Way.entries.filter { it != down }) assertEquals(false, opensShade(home, way))
    }

    @Test
    fun loadingShowsTheFilesShapeOrNothing() {
        assertEquals(HomeBody.SKELETON, homeBody(AppsLoad.LOADING, file, 0))
        // No file yet (first run): nothing to shape a skeleton with.
        assertEquals(HomeBody.NOTHING, homeBody(AppsLoad.LOADING, null, 0))
    }

    @Test
    fun anEmptyListSaysSoInsteadOfAnEmptyHome() {
        assertEquals(HomeBody.APPS_DIDNT_LOAD, homeBody(AppsLoad.EMPTY, file, 0))
        assertEquals(HomeBody.APPS_DIDNT_LOAD, homeBody(AppsLoad.EMPTY, null, 0))
    }

    @Test
    fun aLoadedListShowsHomeOrItsEmptyState() {
        assertEquals(HomeBody.GRID, homeBody(AppsLoad.LOADED, file, 1))
        assertEquals(HomeBody.EMPTY, homeBody(AppsLoad.LOADED, file, 0))
        // A broken file with no last good layout: the banner alone.
        assertEquals(HomeBody.NOTHING, homeBody(AppsLoad.LOADED, null, 0))
    }
}
