package com.spadaval.lor.home

import com.spadaval.lor.testing.assertFalse
import com.spadaval.lor.testing.assertTrue
import kotlin.test.Test

class MotionTest {
    /** The Fold's cover is about 411 dp wide and 960 dp tall. */
    private val w = 411f
    private val h = 960f

    @Test
    fun aHorizontalMoveCommitsAt64DpOrAFifthOfANarrowScreen() {
        // 64 dp of 411 is 0.156.
        assertFalse(FollowMotion.settles(fromOpen = false, start = 0f, shown = 0.15f, upDpS = 100f, sizeDp = w))
        assertTrue(FollowMotion.settles(fromOpen = false, start = 0f, shown = 0.16f, upDpS = -100f, sizeDp = w))
        // From open: back 64 dp closes it.
        assertTrue(FollowMotion.settles(fromOpen = true, start = 1f, shown = 0.85f, upDpS = 0f, sizeDp = w))
        assertFalse(FollowMotion.settles(fromOpen = true, start = 1f, shown = 0.84f, upDpS = 0f, sizeDp = w))
        // A pane 200 dp wide commits at a fifth of it, 40 dp, not 64.
        com.spadaval.lor.testing.assertEquals(40f, FollowMotion.commitDp(200f, vertical = false), 1e-4f)
        com.spadaval.lor.testing.assertEquals(64f, FollowMotion.commitDp(w, vertical = false), 1e-4f)
        assertTrue(FollowMotion.settles(fromOpen = false, start = 0f, shown = 0.21f, upDpS = 0f, sizeDp = 200f))
        // The swipes that fell back at 30% and 800 dp/s (lor-83uq's log, as page swipes) now go.
        assertTrue(FollowMotion.settles(fromOpen = false, start = 0f, shown = 0.155f, upDpS = 700f, sizeDp = w))
        assertTrue(FollowMotion.settles(fromOpen = false, start = 0f, shown = 0.194f, upDpS = 462f, sizeDp = w))
    }

    @Test
    fun aMoveCaughtNearAnEndCanStillBeTakenToTheOther() {
        // Caught closing at 0.9 and dragged fully open, let go slowly: it opens. The point is 30% of what is left.
        assertTrue(FollowMotion.settles(fromOpen = false, start = 0.9f, shown = 1f, upDpS = 0f, sizeDp = w))
        assertFalse(FollowMotion.settles(fromOpen = false, start = 0.9f, shown = 0.92f, upDpS = 0f, sizeDp = w))
        // The mirror: caught at 0.1 from open and pulled fully shut, it closes.
        assertFalse(FollowMotion.settles(fromOpen = true, start = 0.1f, shown = 0f, upDpS = 0f, sizeDp = w))
        assertTrue(FollowMotion.settles(fromOpen = true, start = 0.1f, shown = 0.08f, upDpS = 0f, sizeDp = w))
        // The point is never past either end, wherever the gesture started, on either axis.
        for (v in listOf(false, true)) {
            for (s in listOf(0f, 0.5f, 0.9f, 0.99f)) assertTrue(FollowMotion.commitPoint(false, s, h, v) <= 1f)
            for (s in listOf(1f, 0.5f, 0.1f, 0.01f)) assertTrue(FollowMotion.commitPoint(true, s, h, v) >= 0f)
        }
    }

    @Test
    fun aFlingDecidesByItsDirectionOnceItHasGone16Dp() {
        // 16 dp of 411 is 0.039.
        assertTrue(FollowMotion.settles(fromOpen = false, start = 0f, shown = 0.05f, upDpS = 351f, sizeDp = w))
        // At 350 dp/s or under it goes by distance; a faster flick that went nowhere stays.
        assertFalse(FollowMotion.settles(fromOpen = false, start = 0f, shown = 0.05f, upDpS = 350f, sizeDp = w))
        assertFalse(FollowMotion.settles(fromOpen = false, start = 0f, shown = 0.03f, upDpS = 1200f, sizeDp = w))
        // A fling back toward where it started stays, however far it had gone.
        assertFalse(FollowMotion.settles(fromOpen = false, start = 0f, shown = 0.8f, upDpS = -400f, sizeDp = w))
        assertTrue(FollowMotion.settles(fromOpen = true, start = 1f, shown = 0.2f, upDpS = 400f, sizeDp = w))
        assertFalse(FollowMotion.settles(fromOpen = true, start = 1f, shown = 0.9f, upDpS = -400f, sizeDp = w))
    }

    @Test
    fun aVerticalMoveCommitsAt80DpOrAFlingPast16Dp() {
        // lor-83uq's releases from the Fold's log, on the 960 dp tall cover screen.
        assertTrue(FollowMotion.settles(fromOpen = false, start = 0f, shown = 0.155f, upDpS = 700f, sizeDp = h, vertical = true))
        assertTrue(FollowMotion.settles(fromOpen = false, start = 0f, shown = 0.194f, upDpS = 462f, sizeDp = h, vertical = true))
        assertFalse(FollowMotion.settles(fromOpen = false, start = 0f, shown = 0.15f, upDpS = -489f, sizeDp = h, vertical = true))
        assertFalse(FollowMotion.settles(fromOpen = false, start = 0f, shown = 0.01f, upDpS = 440f, sizeDp = h, vertical = true))
        // A slow release goes by distance: 80 dp is 0.0833 of 960.
        assertFalse(FollowMotion.settles(fromOpen = false, start = 0f, shown = 0.08f, upDpS = 0f, sizeDp = h, vertical = true))
        assertTrue(FollowMotion.settles(fromOpen = false, start = 0f, shown = 0.09f, upDpS = 0f, sizeDp = h, vertical = true))
        // A fling just past 16 dp (0.0167 of 960) goes.
        assertTrue(FollowMotion.settles(fromOpen = false, start = 0f, shown = 0.018f, upDpS = 351f, sizeDp = h, vertical = true))
        // The mirror, from open (the drawer closing): down 86 dp slowly closes, 67 dp stays open.
        assertFalse(FollowMotion.settles(fromOpen = true, start = 1f, shown = 0.91f, upDpS = 0f, sizeDp = h, vertical = true))
        assertTrue(FollowMotion.settles(fromOpen = true, start = 1f, shown = 0.93f, upDpS = 0f, sizeDp = h, vertical = true))
        // From open, a fling down past 16 dp closes, and one back up keeps it open however far it went.
        assertFalse(FollowMotion.settles(fromOpen = true, start = 1f, shown = 0.97f, upDpS = -500f, sizeDp = h, vertical = true))
        assertTrue(FollowMotion.settles(fromOpen = true, start = 1f, shown = 0.5f, upDpS = 500f, sizeDp = h, vertical = true))
        // A vertical move is not held to the horizontal 64 dp: 70 dp up, slowly, stays.
        assertFalse(FollowMotion.settles(fromOpen = false, start = 0f, shown = 70f / h, upDpS = 0f, sizeDp = h, vertical = true))
        assertTrue(FollowMotion.settles(fromOpen = false, start = 0f, shown = 70f / h, upDpS = 0f, sizeDp = h))
    }

    @Test
    fun theTickIsAtTheCommitPointEitherWay() {
        val p = FollowMotion.commitPoint(false, 0f, w)
        assertTrue(FollowMotion.crossed(p, 0.1f, 0.2f))
        assertTrue(FollowMotion.crossed(p, 0.2f, 0.1f))
        assertFalse(FollowMotion.crossed(p, 0.4f, 0.5f))
        assertTrue(FollowMotion.crossed(FollowMotion.commitPoint(true, 1f, w), 0.9f, 0.8f))
    }

    @Test
    fun aSwipeTakesTheAxisItLeansAlongByAQuarter() {
        // The grid moves the other way from the finger.
        com.spadaval.lor.testing.assertEquals(Way.RIGHT, Way.ofSwipe(-50f, 10f))
        com.spadaval.lor.testing.assertEquals(Way.LEFT, Way.ofSwipe(50f, -40f))
        com.spadaval.lor.testing.assertEquals(Way.DOWN, Way.ofSwipe(10f, -50f))
        com.spadaval.lor.testing.assertEquals(Way.UP, Way.ofSwipe(-40f, 50f))
        // Exactly 1.25 times is enough; a diagonal short of it picks no axis yet.
        com.spadaval.lor.testing.assertEquals(Way.RIGHT, Way.ofSwipe(-50f, 40f))
        com.spadaval.lor.testing.assertEquals(null, Way.ofSwipe(-50f, 41f))
        com.spadaval.lor.testing.assertEquals(null, Way.ofSwipe(30f, 30f))
    }

    @Test
    fun theShadeOpensOnlyOnADeliberatePullDown() {
        // A tap that drifts 10 or 30 dp down leaves the shade shut; 36 dp opens it; a pull up never does.
        assertFalse(FollowMotion.pullsShade(10f))
        assertFalse(FollowMotion.pullsShade(35.9f))
        assertTrue(FollowMotion.pullsShade(36f))
        assertTrue(FollowMotion.pullsShade(200f))
        assertFalse(FollowMotion.pullsShade(-200f))
    }

    @Test
    fun aFolderStartsOnItsTileAndEndsInPlace() {
        val card = floatArrayOf(100f, 500f, 900f, 1300f)
        val tile = floatArrayOf(40f, 300f, 200f, 460f)
        val start = FolderMotion.at(0f, card, tile)
        com.spadaval.lor.testing.assertEquals(0.2f, start.scale, 1e-4f)
        // The card's centre (500, 900) is moved onto the tile's (120, 380).
        com.spadaval.lor.testing.assertEquals(-380f, start.dx, 1e-3f)
        com.spadaval.lor.testing.assertEquals(-520f, start.dy, 1e-3f)
        com.spadaval.lor.testing.assertEquals(0f, start.alpha, 1e-4f)
        val end = FolderMotion.at(1f, card, tile)
        com.spadaval.lor.testing.assertEquals(1f, end.scale, 1e-4f)
        com.spadaval.lor.testing.assertEquals(0f, end.dx, 1e-4f)
        com.spadaval.lor.testing.assertEquals(1f, end.alpha, 1e-4f)
        // Gone from home: a fade in place.
        val fade = FolderMotion.at(0.5f, card, null)
        com.spadaval.lor.testing.assertEquals(1f, fade.scale, 1e-4f)
        com.spadaval.lor.testing.assertEquals(0.5f, fade.alpha, 1e-4f)
    }

    @Test
    fun backScalesTheOpenCardAboutItsTile() {
        val card = floatArrayOf(100f, 500f, 900f, 1300f)
        val tile = floatArrayOf(40f, 300f, 200f, 460f)
        val f = FolderMotion.at(1f, card, tile, back = 0.9f)
        com.spadaval.lor.testing.assertEquals(0.9f, f.scale, 1e-4f)
        // The centre (500, 900) moves a tenth of the way to the tile's (120, 380).
        com.spadaval.lor.testing.assertEquals(-38f, f.dx, 1e-3f)
        com.spadaval.lor.testing.assertEquals(-52f, f.dy, 1e-3f)
        // Without back, nothing changes; at the tile, back keeps it there.
        com.spadaval.lor.testing.assertEquals(0f, FolderMotion.at(1f, card, tile).dx, 1e-4f)
        com.spadaval.lor.testing.assertEquals(-380f, FolderMotion.at(0f, card, tile, back = 0.9f).dx, 1e-3f)
    }

    @Test
    fun itemKeysAreUniqueForFoldersWithOneNameAndFollowTheirItems() {
        val a = AppRef("com.a")
        val f1 = Folder("Tools", listOf(AppRef("com.b")))
        val f2 = Folder("Tools", listOf(AppRef("com.c")))
        val keys = itemKeys(listOf(a, f1, f2))
        com.spadaval.lor.testing.assertEquals(3, keys.toSet().size)
        // The same items in another order keep their keys (apps and the folder names that differ).
        val b = AppRef("com.b", "com.b.Main")
        val f = Folder("Media", emptyList())
        val one = itemKeys(listOf(a, b, f)).zip(listOf(a, b, f)).toMap()
        val other = itemKeys(listOf(f, a, b)).zip(listOf(f, a, b)).toMap()
        com.spadaval.lor.testing.assertEquals(one, other)
    }
}
