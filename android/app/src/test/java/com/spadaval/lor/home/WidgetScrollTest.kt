package com.spadaval.lor.home

import android.app.Application
import android.view.View
import android.view.View.MeasureSpec
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ScrollView
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/**
 * Which swipes a widget keeps from the launcher's grid (lor-3lm3): any view under the finger that
 * can still scroll that way, not only an `AbsListView`, and sideways as well as up and down.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class, manifest = Config.NONE)
class WidgetScrollTest {
    private val context = RuntimeEnvironment.getApplication()

    /** A 200 x 400 widget: a `ScrollView` over its top half, a `HorizontalScrollView` over its bottom half, each with more than it shows. */
    private fun widget(): Triple<FrameLayout, ScrollView, HorizontalScrollView> {
        val root = FrameLayout(context)
        val down = ScrollView(context).apply { addView(View(context).apply { minimumHeight = 1000 }) }
        val across = HorizontalScrollView(context).apply { addView(View(context).apply { minimumWidth = 1000 }) }
        root.addView(down, FrameLayout.LayoutParams(200, 200))
        root.addView(across, FrameLayout.LayoutParams(200, 200).apply { topMargin = 200 })
        root.measure(MeasureSpec.makeMeasureSpec(200, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(400, MeasureSpec.EXACTLY))
        root.layout(0, 0, 200, 400)
        return Triple(root, down, across)
    }

    private fun takes(root: ViewGroup, x: Int, y: Int) = Way.entries.filter { viewScrolls(root, x, y, it) }.toSet()

    @Test
    fun aScrollViewKeepsTheSwipeItCanStillScroll() {
        val (root, down, _) = widget()
        // At its top it scrolls on (a finger going up moves the grid down), and no other way.
        assertEquals(setOf(Way.DOWN), takes(root, 100, 100))
        down.scrollTo(0, 300)
        assertEquals(setOf(Way.DOWN, Way.UP), takes(root, 100, 100))
        // At its end the swipe on is the grid's again.
        down.scrollTo(0, 800)
        assertEquals(setOf(Way.UP), takes(root, 100, 100))
    }

    @Test
    fun aSidewaysScrollerKeepsASidewaysSwipeAndOnlyUnderTheFinger() {
        val (root, _, across) = widget()
        // A finger going left moves the grid right, and scrolls the row on.
        assertEquals(setOf(Way.RIGHT), takes(root, 100, 300))
        across.scrollTo(400, 0)
        assertEquals(setOf(Way.RIGHT, Way.LEFT), takes(root, 100, 300))
        across.scrollTo(800, 0)
        assertEquals(setOf(Way.LEFT), takes(root, 100, 300))
        // The part of the widget over the other scroller still answers for itself.
        assertEquals(setOf(Way.DOWN), takes(root, 100, 100))
    }

    @Test
    fun aWidgetWithNothingToScrollLeavesEverySwipeToTheGrid() {
        val root = FrameLayout(context)
        root.addView(View(context), FrameLayout.LayoutParams(200, 400))
        root.measure(MeasureSpec.makeMeasureSpec(200, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(400, MeasureSpec.EXACTLY))
        root.layout(0, 0, 200, 400)
        assertEquals(emptySet<Way>(), takes(root, 100, 100))
        // A hidden scroller takes nothing.
        val (hidden, down, _) = widget()
        down.visibility = View.GONE
        assertEquals(emptySet<Way>(), takes(hidden, 100, 100))
    }
}
