package com.spadaval.lor.home

import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetHostView
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProviderInfo
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Bundle
import android.util.Log
import android.util.SizeF
import android.view.View
import android.view.ViewGroup
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import kotlin.math.roundToInt

/*
 * The Android half of Widgets.kt (lor-r0f9): the process's widget host, a widget's own view, and
 * what the picker and the block read from Android. The block, its menu and resize frame, the note
 * for a gone widget and the picker sheet are drawn in homecore. Borrowed as Widgets.kt says.
 */

private const val TAG = "LorWidgets"

/**
 * The process's widget host (lor-r0f9), held by [HomeStore]: the ids LoR bound, their views, and
 * the sweep of ids no layout names, once per process when `layout.json` first parses.
 */
class WidgetHost(context: Context) {
    private val app = context.applicationContext
    val manager: AppWidgetManager = AppWidgetManager.getInstance(app)
    val host: AppWidgetHost = object : AppWidgetHost(app, HOST_ID) {
        override fun onCreateView(context: Context, appWidgetId: Int, appWidget: AppWidgetProviderInfo?): AppWidgetHostView = LorWidgetView(context)
    }
    private var swept = false

    /** From [HomeActivity.onStart]: widgets get their updates while home is started. */
    fun startListening() = try {
        host.startListening()
    } catch (e: RuntimeException) {
        Log.w(TAG, "the host can't start listening", e)
    }

    /** From [HomeActivity.onStop]. */
    fun stopListening() = try {
        host.stopListening()
    } catch (e: RuntimeException) {
        Log.w(TAG, "the host can't stop listening", e)
    }

    /** The provider bound to [id] when it is [provider]; null when the widget is gone (decision lor-9wlx). */
    fun info(id: Int, provider: String): AppWidgetProviderInfo? =
        manager.getAppWidgetInfo(id)?.takeIf { it.provider == ComponentName.unflattenFromString(provider) }

    /** A new view of the widget [id], made with the application context as Kvaesitso does. */
    fun view(id: Int, info: AppWidgetProviderInfo): LorWidgetView = host.createView(app, id, info) as LorWidgetView

    /**
     * Deletes every id the host holds that no layout of [files] names, the first time it is called
     * in the process; the caller passes `layout.json` and `layout.good.json` as they parsed, and
     * doesn't call it while `layout.json` doesn't parse (decision lor-9wlx).
     */
    fun sweep(files: List<LayoutFile>) {
        if (swept || files.isEmpty()) return
        swept = true
        // A failure here must not fail the read it follows; the next process tries again.
        try {
            val held = host.appWidgetIds.toList()
            val gone = widgetIdsToDelete(held, files)
            gone.forEach { host.deleteAppWidgetId(it) }
            Log.i(TAG, "sweep: the host holds $held; deleted $gone")
        } catch (e: RuntimeException) {
            Log.w(TAG, "sweep failed", e)
        }
    }

    companion object {
        /** Launcher3's host id. */
        const val HOST_ID = 1024
    }
}

class LorWidgetView(context: Context) : AppWidgetHostView(context) {
    private var told: SizeF? = null

    /**
     * Whether something the widget holds, under ([x], [y]) in this view's px, takes a swipe that
     * would move the grid [way] ([viewScrolls]).
     */
    fun scrolls(x: Float, y: Float, way: Way): Boolean = viewScrolls(this, x.toInt(), y.toInt(), way)

    /** Tells the widget [id] it is [width] by [height] dp, when that changed (decision lor-9wlx). */
    fun tellSize(id: Int, width: Float, height: Float) {
        val size = SizeF(width, height)
        if (size == told) return
        told = size
        updateAppWidgetSize(Bundle(), listOf(size))
        Log.i(TAG, "size $id: ${width.roundToInt()}x${height.roundToInt()} dp")
    }

}

/**
 * Whether a visible view of [root] under ([x], [y]), in [root]'s px, can still scroll the way a
 * swipe that would move the grid [way] scrolls it (lor-3lm3). Any view answers for itself, by
 * `canScrollVertically` or `canScrollHorizontally`: a `ScrollView`, a `StackView` or a
 * horizontal list as well as the `AbsListView` this used to look for alone, and sideways as well
 * as up and down. [root] itself is not asked: it is the widget's frame.
 */
internal fun viewScrolls(root: ViewGroup, x: Int, y: Int, way: Way): Boolean {
    val r = android.graphics.Rect()
    fun under(v: View): Boolean {
        if (v.visibility != View.VISIBLE) return false
        if (v !== root) {
            v.getDrawingRect(r)
            root.offsetDescendantRectToMyCoords(v, r)
            if (!r.contains(x, y)) return false
            // The grid moves the way the content does: a finger going up moves both down.
            if (if (way.horizontal) v.canScrollHorizontally(way.sign) else v.canScrollVertically(way.sign)) return true
        }
        if (v is ViewGroup) for (i in 0 until v.childCount) if (under(v.getChildAt(i))) return true
        return false
    }
    return under(root)
}

/** A bound widget's facts, with Android's record of its provider, which its view needs. */
class LauncherWidgetFacts(val info: AppWidgetProviderInfo, label: String) : WidgetFacts(
    label, info.maxResizeWidth,
)

/** The widget's own view, as [WidgetBlock] used to draw it in place. */
@Composable
internal fun LauncherWidgetView(widgets: WidgetHost, block: StackBlock.Widget, facts: WidgetFacts, widthDp: Float, modifier: Modifier) {
    val info = (facts as LauncherWidgetFacts).info
    val view = remember { arrayOfNulls<LorWidgetView>(1) }
    AndroidView(
        factory = { widgets.view(block.id, info).also { v -> view[0] = v; v.contentDescription = facts.label } },
        modifier = modifier.scrollsInGridAt { at, way -> view[0]?.scrolls(at.x, at.y, way) == true },
        update = { v ->
            v.tellSize(block.id, widthDp, block.height.toFloat())
        },
    )
}

/** The label of [provider]'s app, a disabled one too; its package name when it isn't installed. */
internal fun appLabel(context: Context, provider: String): String {
    val pkg = ComponentName.unflattenFromString(provider)?.packageName ?: return provider
    val pm = context.packageManager
    return try {
        pm.getApplicationInfo(pkg, PackageManager.MATCH_DISABLED_COMPONENTS).loadLabel(pm).toString()
    } catch (e: PackageManager.NameNotFoundException) {
        pkg
    }
}
