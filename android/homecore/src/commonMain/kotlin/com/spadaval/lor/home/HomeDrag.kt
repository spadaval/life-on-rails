package com.spadaval.lor.home

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationVector2D
import androidx.compose.animation.core.VectorConverter
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.lerp
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedback
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.round
import com.spadaval.lor.lab.labAnchor
import com.spadaval.lor.ui.Motion
import com.spadaval.lor.ui.Mute
import com.spadaval.lor.ui.Or
import com.spadaval.lor.ui.PanelFace
import com.spadaval.lor.ui.Round
import com.spadaval.lor.ui.Txt
import com.spadaval.lor.ui.Type
import com.spadaval.lor.ui.panel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.math.roundToInt

/*
 * The drag on screen (lor-znz1; Drag.kt holds what it decides, Drop.kt what it writes).
 *
 * The Home pages rewrite (8d0d00c0) removed this layer, and with it the only thing that took a
 * held icon's moves: a press held on an icon opened its menu, and the move that followed went to
 * the pages' finger, which turned the page. [dragging] is back as the press's one owner: it sits
 * on home's root before the pages' finger, in the same pass, so from the long press on every move
 * of that pointer is its own and nothing under it (the pages, a scrolling stack, the tile's click)
 * sees one.
 */

/** Where an app or folder tile's icon sits in its cell: 4 dp down, the look's icon size across. */
internal class TileIcon(val top: Float, val size: Float)

@Composable
internal fun rememberTileIcon(): TileIcon {
    val density = LocalDensity.current
    val size = iconSize
    return remember(density, size) { with(density) { TileIcon(4.dp.toPx(), size.toPx()) } }
}

internal fun Rect.toBounds() = Bounds(left, top, right, bottom)

/** Reports where this is as a drop zone while it is laid out; null for none. */
@Composable
internal fun Modifier.dropZone(drag: DragState, key: Any, zone: (Bounds) -> DropMark?): Modifier {
    val k = "zone" to key
    DisposableEffect(k) { onDispose { drag.zones.remove(k) } }
    return onGloballyPositioned { c ->
        val z = zone(c.boundsInRoot().toBounds())
        if (z != null) drag.zones[k] = z else drag.zones.remove(k)
    }
}

/** Reports where this is as something a long press and a move can pick up. */
@Composable
internal fun Modifier.dragSource(drag: DragState, key: Any, source: (Bounds) -> Source?): Modifier {
    val k = "source" to key
    DisposableEffect(k) { onDispose { drag.sources.remove(k) } }
    return onGloballyPositioned { c ->
        val s = source(c.boundsInRoot().toBounds())
        if (s != null) drag.sources[k] = s else drag.sources.remove(k)
    }
}

/** What a press picks up: where it is in the file, the item, and the app or folder drawn. */
internal class Picked(val from: From.At, val item: LayoutItem, val app: HomeApp?, val folder: ResolvedFolder?)

/**
 * Follows a press on a Home icon from its start to its drop (launcher polish 4.3), in the Initial
 * pass so nothing under it sees the moves it takes.
 *
 * Until the long press, the press is whatever is under it's: a lift is a tap, a move past the
 * touch slop a swipe. From the long press (the tile opened its menu) the pointer is reserved:
 * every move is taken here, so the pages never turn under a held icon. A lift where it is leaves
 * the menu open. A move past the touch slop from the press picks the icon up ([pick], looked up
 * in the file drawn then), which closes the menu; the drop is [drop]'s.
 */
internal fun Modifier.dragging(ui: HomeUi, haptics: HapticFeedback, home: () -> HomeContext, pick: (Slot) -> Picked?, drop: (Held, Target?) -> Unit): Modifier = pointerInput(ui) {
    val drag = ui.drag
    val edge = 24.dp.toPx()
    awaitEachGesture {
        val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        // Nothing is picked up from the overview or under a sheet; under an open menu a press only closes it.
        if (down.isConsumed || ui.overview || ui.widgetPicker != null || ui.resizing != null || ui.popovers.open != null || ui.drawer) return@awaitEachGesture
        val source = drag.sourceAt(down.position, if (ui.folder != null) 1 else 0) ?: return@awaitEachGesture
        if (home().file == null || drag.held != null) return@awaitEachGesture
        // Up to the long press: a lift or a move past the slop is a tap, a scroll or a swipe.
        val early = withTimeoutOrNull(viewConfiguration.longPressTimeoutMillis) {
            var ended = false
            while (!ended) {
                val c = awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull { it.id == down.id }
                ended = c == null || !c.pressed || (c.position - down.position).getDistance() > viewConfiguration.touchSlop
            }
            true
        }
        if (early != null) return@awaitEachGesture
        // The menu is open and the pointer is this handler's. Past the slop, the icon is picked up.
        while (true) {
            val c = awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull { it.id == down.id } ?: return@awaitEachGesture
            // Let go where it was pressed: the menu stays.
            if (!c.pressed) return@awaitEachGesture
            c.consume()
            if ((c.position - down.position).getDistance() <= viewConfiguration.touchSlop) continue
            // What is there now, in the file home draws now.
            val now = home()
            val file = now.file ?: return@awaitEachGesture
            val picked = pick(source.slot) ?: return@awaitEachGesture
            if (file.locked) {
                // Locked, nothing is picked up (lor-zzyy), as Lawnchair's `Workspace.beginDragShared`
                // starts no drag (Apache-2.0); the bar says why, once. A folder's long press said it.
                if (picked.item !is Folder) now.sayLocked()
                haptics.performHapticFeedback(HapticFeedbackType.Reject)
                // The rest of the press is taken, so the pages don't turn under it either.
                while (true) {
                    val m = awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull { it.id == down.id } ?: return@awaitEachGesture
                    if (!m.pressed) return@awaitEachGesture
                    m.consume()
                }
            }
            // A new pickup ends a settle at once, and ticks (launcher polish 7.5).
            drag.settling = null
            drag.held = Held(file, picked.from, picked.item, picked.app, picked.folder, now::nameFor).also { it.finger = c.position }
            haptics.performHapticFeedback(HapticFeedbackType.GestureThresholdActivate)
            break
        }
        val held = drag.held ?: return@awaitEachGesture
        val exit = FolderExit()
        while (true) {
            val c = awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull { it.id == down.id }
            // A home press, or home going off screen, put it back.
            if (drag.held !== held) return@awaitEachGesture
            if (c == null) {
                drag.held = null
                return@awaitEachGesture
            }
            c.consume()
            held.finger = c.position
            val width = size.width.toFloat()
            // Only what is on screen: a page coming in or going out takes no drop.
            val zones = held.work.current.zones(drag.zones.values.filter { !it.box.empty && it.box.centerX in 0f..width })
            val t = targetAt(c.position.x, c.position.y, zones, held.isFolder, ui.folder?.spot, held.spot)
            if (!c.pressed) {
                drop(held, t)
                return@awaitEachGesture
            }
            if (t is Target.Onto || t == Target.Remove) {
                held.pending = null
                held.lit = t.takeIf { held.takes(it) }
            } else {
                held.lit = null
                held.pending = t
            }
            // Out of an open folder's name row and apps for 400 ms closes it (lor-gnk0's rule).
            val area = ui.folder?.let { open -> zones.firstOrNull { (it as? Zone.Area)?.place == Place.InFolder(open.spot) } }
            if (area != null && exit.closes(area.box, c.position.x, c.position.y, c.uptimeMillis)) ui.folder = null
            held.edge = when {
                ui.folder != null -> 0
                c.position.x < edge -> -1
                c.position.x > width - edge -> 1
                else -> 0
            }
        }
    }
}

/**
 * Eases a tile from its old place in its parent to its new one over `MOVE` (launcher polish 7.5;
 * Compose's `onPlaced` and `Animatable` pattern), only while something is held or settling, so
 * home never moves on its own: a reread, an Undo, a look change or a cold start puts tiles in
 * place at once.
 */
internal fun Modifier.animatePlacement(drag: DragState): Modifier = composed {
    val scope = rememberCoroutineScope()
    var target by remember { mutableStateOf<IntOffset?>(null) }
    // Not state: replacing it during placement shouldn't ask for another layout.
    val anim = remember { arrayOfNulls<Animatable<IntOffset, AnimationVector2D>>(1) }
    onPlaced { target = it.positionInParent().round() }
        .offset {
            val t = target ?: return@offset IntOffset.Zero
            val a = anim[0]
            when {
                a == null || (a.targetValue != t && drag.held == null && drag.settling == null) -> {
                    // Nothing held: the tile is where it is now.
                    anim[0] = Animatable(t, IntOffset.VectorConverter)
                    IntOffset.Zero
                }
                else -> {
                    if (a.targetValue != t) scope.launch { a.animateTo(t, Motion.move()) }
                    a.value - t
                }
            }
        }
}

/** The held item, under the finger, above everything: a little larger than its tile, so it reads as lifted. */
@Composable
internal fun HeldItem(held: Held) {
    val density = LocalDensity.current
    val size = iconSize
    val half = with(density) { (size / 2).toPx() }
    Box(
        Modifier.offset { IntOffset((held.finger.x - half).roundToInt(), (held.finger.y - half).roundToInt()) }
            .graphicsLayer { scaleX = HELD_SCALE; scaleY = HELD_SCALE }
            .labAnchor("held"),
    ) {
        when {
            held.app != null -> AppIcon(held.app, size)
            held.folder != null -> FolderIcon(held.folder)
        }
    }
}

/** How much larger than its tile a held icon is drawn. */
private const val HELD_SCALE = 1.12f

/**
 * The icon let go (launcher polish 7.5), from where the finger left it to its tile's icon, read
 * from the laid-out sources each frame so it goes where home now draws the tile. With no tile on
 * screen to go to, it fades where it is.
 */
@Composable
internal fun SettleItem(s: Settle, drag: DragState, layout: Layout?, progress: () -> Float) {
    val density = LocalDensity.current
    val size = iconSize
    val half = with(density) { (size / 2).toPx() }
    val iconTop = with(density) { 4.dp.toPx() }
    var width by remember { mutableIntStateOf(0) }
    // The tile that is at [Settle.to] in the layout drawn, by what it is.
    val slot = remember(s, layout) { s.to?.let { layout?.slotOf(it) } }
    fun target(): Offset? {
        if (s.kind == Settle.Kind.FADE || slot == null) return null
        val src = drag.sources.values.firstOrNull { it.slot == slot && !it.box.empty && it.box.centerX in 0f..width.toFloat() } ?: return null
        val b = src.box
        // A tile's icon sits 4 dp down.
        return Offset(b.centerX, b.top + iconTop + half)
    }
    Box(Modifier.fillMaxSize().onSizeChanged { width = it.width }) {
        Box(
            Modifier
                .offset {
                    val p = progress()
                    val at = target()?.let { lerp(s.from, it, p) } ?: s.from
                    IntOffset((at.x - half).roundToInt(), (at.y - half).roundToInt())
                }
                .graphicsLayer {
                    val p = progress()
                    val gone = target() == null
                    // Back to its tile's size as it lands.
                    val grown = 1f + (HELD_SCALE - 1f) * (1f - p)
                    scaleX = grown
                    scaleY = grown
                    // Onto a tile it fades over the motion's last QUICK; with nowhere to go, over all of it.
                    val fadeFrom = 1f - Motion.QUICK.toFloat() / Motion.MOVE
                    alpha = when {
                        gone -> 1f - p
                        s.kind == Settle.Kind.ONTO -> if (p < fadeFrom) 1f else 1f - (p - fadeFrom) / (1f - fadeFrom)
                        else -> 1f
                    }
                },
        ) {
            when {
                s.app != null -> AppIcon(s.app, size)
                s.folder != null -> FolderIcon(s.folder)
            }
        }
    }
}

/** The Remove bar's height and margin. */
private val RemoveBarHeight = 56.dp
private val RemoveBarMargin = 12.dp

/** How far below the top a stack's first row starts, so the Remove bar covers none of it (6.8's critique). */
internal val BarClear = RemoveBarHeight + RemoveBarMargin * 2

/** Remove, at the top while something is held: a drop on it takes the item off home. */
@Composable
internal fun RemoveBar(drag: DragState, modifier: Modifier) {
    val held = drag.held ?: return
    val lit = held.lit == Target.Remove
    Box(
        modifier.padding(RemoveBarMargin).fillMaxWidth().height(RemoveBarHeight)
            .panel(PanelFace, Round.large)
            .then(if (lit) Modifier.background(Or.copy(alpha = 0.16f), Round.large) else Modifier)
            .labAnchor("remove-bar")
            .dropZone(drag, "remove") { b -> DropMark.Remove(b) },
        contentAlignment = Alignment.Center,
    ) {
        Text("Remove", style = Type.body.copy(color = if (lit) Txt else Mute))
    }
}
