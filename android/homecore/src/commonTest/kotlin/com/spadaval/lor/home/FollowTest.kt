package com.spadaval.lor.home

import com.spadaval.lor.testing.assertEquals
import com.spadaval.lor.testing.assertFalse
import com.spadaval.lor.testing.assertTrue
import kotlin.test.Test

/** The finger on a [Follow] (lor-eo1g): what the drawer and the grid's axes share. */
class FollowTest {
    private class Run(start: Float, target: Float) {
        val follow = Follow(start).also { it.target = target }
        var ticks = 0
        var committed: Boolean? = null
        var heldAtCommit: Boolean? = null
        val finger = FollowFinger(follow, 1000f, 2f, onTick = { ticks++ }) { toOne, _ ->
            committed = toOne
            heldAtCommit = follow.held
        }
    }

    @Test
    fun aFingerHoldsTheFollowAndMovesIt1To1() {
        val r = Run(0f, 0f)
        assertTrue(r.follow.held)
        // 400 px toward 1 (negative travel) over 1000 px is 0.4.
        r.finger.move(-400f)
        assertEquals(0.4f, r.follow.position, 1e-5f)
        // Never past either end.
        r.finger.move(-1500f)
        assertEquals(1f, r.follow.position, 1e-5f)
        r.finger.move(300f)
        assertEquals(0f, r.follow.position, 1e-5f)
    }

    @Test
    fun theCommitPointTicksOncePerCrossingEitherWay() {
        // 500 dp wide: the point is 64 dp along, 128 px, 0.128.
        val r = Run(0f, 0f)
        r.finger.move(-100f)
        assertEquals(0, r.ticks)
        r.finger.move(-150f) // past it
        assertEquals(1, r.ticks)
        r.finger.move(-400f) // still past
        assertEquals(1, r.ticks)
        r.finger.move(-100f) // back short of it
        assertEquals(2, r.ticks)
        // From 1 (target 1), the point is 64 dp back: 0.872.
        val o = Run(1f, 1f)
        o.finger.move(100f)
        assertEquals(0, o.ticks)
        o.finger.move(150f)
        assertEquals(1, o.ticks)
    }

    @Test
    fun aSlowReleaseSettlesBySideOfTheCommitPoint() {
        val short = Run(0f, 0f)
        short.finger.move(-100f)
        short.finger.release(0f)
        assertEquals(false, short.committed)
        assertEquals(0f, short.follow.target, 0f)
        assertFalse(short.follow.held)
        assertEquals(true, short.heldAtCommit)

        val past = Run(0f, 0f)
        past.finger.move(-150f)
        past.finger.release(0f)
        assertEquals(true, past.committed)
        assertEquals(1f, past.follow.target, 0f)
        assertFalse(past.follow.held)

        // From 1, a pull of 50 dp goes back; 75 dp closes.
        val back = Run(1f, 1f)
        back.finger.move(100f)
        back.finger.release(0f)
        assertEquals(1f, back.follow.target, 0f)
        val closes = Run(1f, 1f)
        closes.finger.move(150f)
        closes.finger.release(0f)
        assertEquals(0f, closes.follow.target, 0f)
    }

    @Test
    fun aFlingAgainstThePositionWins() {
        // Moved 90% toward 1, then flung back toward 0 at 1000 dp/s (2000 px/s at density 2): it goes to 0.
        val r = Run(0f, 0f)
        r.finger.move(-900f)
        r.finger.release(2000f)
        assertEquals(false, r.committed)
        assertEquals(0f, r.follow.target, 0f)
        // The settle starts from the finger's velocity, in sizes per second toward 1.
        assertEquals(-2f, r.follow.fling, 1e-5f)
        // The mirror: from 1, pulled to 0.15 and flung up, it stays at 1.
        val o = Run(1f, 1f)
        o.finger.move(850f)
        o.finger.release(-2000f)
        assertEquals(true, o.committed)
        assertEquals(1f, o.follow.target, 0f)
        assertEquals(2f, o.follow.fling, 1e-5f)
    }

    @Test
    fun aFingerCatchingASettleMeasuresFromWhereItCaughtIt() {
        // Caught at 0.5 while closing (target 0): the point is 64 dp on, 0.628.
        val r = Run(0.5f, 0f)
        r.finger.move(-100f) // 0.6
        r.finger.release(0f)
        assertEquals(0f, r.follow.target, 0f)
        val p = Run(0.5f, 0f)
        p.finger.move(-150f) // 0.65
        p.finger.release(0f)
        assertEquals(1f, p.follow.target, 0f)
    }

    @Test
    fun aVerticalFingerTakesTheVerticalRuleInDp() {
        // 1000 px at density 2 is 500 dp: 80 dp is 160 px, where it ticks, and a slow release past it goes.
        val follow = Follow(0f)
        var ticks = 0
        var committed: Boolean? = null
        val finger = FollowFinger(follow, 1000f, 2f, vertical = true, onTick = { ticks++ }) { toOne, _ -> committed = toOne }
        finger.move(-140f)
        assertEquals(0, ticks)
        finger.move(-180f)
        assertEquals(1, ticks)
        finger.release(0f)
        assertEquals(true, committed)
        assertEquals(1f, follow.target, 0f)
    }

    @Test
    fun aCancelledFingerLeavesTheFollowHeadedWhereItWas() {
        // lor-3lm3: dragged 90% of the way to the next page, then the system took the pointer.
        // Nothing commits, and the follow goes back to 0 from where the finger left it.
        var cancelled = 0
        val follow = Follow(0f)
        var committed: Boolean? = null
        val finger = FollowFinger(follow, 1000f, 2f, onTick = {}, onCancel = { cancelled++ }) { toOne, _ -> committed = toOne }
        finger.move(-900f)
        finger.cancel()
        assertEquals(null, committed)
        assertEquals(1, cancelled)
        assertEquals(0f, follow.target, 0f)
        assertEquals(0.9f, follow.position, 1e-5f)
        assertEquals(0f, follow.fling, 0f)
        assertFalse(follow.held)
        // A finger that caught a move already on its way to 1 and was cancelled leaves it going there.
        val going = Follow(0.6f).also { it.target = 1f }
        val caught = FollowFinger(going, 1000f, 2f, onTick = {}) { _, _ -> }
        caught.move(500f)
        caught.cancel()
        assertEquals(1f, going.target, 0f)
        assertFalse(going.held)
    }
}
