package com.spadaval.lor.home

import androidx.compose.foundation.gestures.ScrollableState
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.runtime.Composable
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.hapticfeedback.HapticFeedback
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.AwaitPointerEventScope
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.layout.Layout as ComposeLayout
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.IntOffset
import kotlin.math.roundToInt

/** The launcher follows a horizontal page swipe or a vertical drawer gesture. */

data class PageMove(val to: Cell, val way: Way)

/**
 * The launcher's pages in swipe order: Agent, My Day, the Home pages, and the drawer under them
 * (lor-3lm3). Stored cells identify content only: the file's stacks become the Home pages, its
 * start stack first, and the two pages left of Home and the drawer are always there, whatever
 * `t3`, `lor` or `drawer` panels the file holds. So every `layout.json` gets both left pages
 * without being rewritten. Their cells are off the file's grid, which has no negative cells.
 */
internal fun launcherPanels(layout: Layout, extra: Panel.Stack? = null): List<Panel> {
    // [extra] is the empty page a drag shows for a drop that makes one, where the file will have it.
    val stacks = (layout.panels.filterIsInstance<Panel.Stack>() + listOfNotNull(extra))
        .sortedWith(compareBy({ it.at != layout.start.narrow }, { it.at.row }, { it.at.column }))
    return listOf(Panel.T3(Cell(-2, 0)), Panel.Lor(Cell(-1, 0))) +
        stacks.ifEmpty { listOf(Panel.Stack(Layout.HOME, listOf(StackBlock.Clock, StackBlock.Apps(emptyList())))) } +
        Panel.Drawer(Cell(-1, 1))
}

class LauncherPages {
    var cell by mutableStateOf(Layout.HOME)
    var move by mutableStateOf<PageMove?>(null)
    val follow = Follow()
    var start by mutableStateOf(Layout.HOME)
    var panels by mutableStateOf<List<Panel>>(emptyList())
        private set
    var onLeftDrawer: () -> Unit = {}
    val drawerCell get() = panels.last().at
    var returnPage by mutableStateOf(Layout.HOME)
        private set
    val target get() = move?.takeIf { follow.target == 1f }?.to ?: cell
    fun panel(at: Cell) = panels.firstOrNull { it.at == at }
    fun heading(at: Cell) = target == at

    fun update(pages: List<Panel>) {
        panels = pages
        if (panel(returnPage) == null) returnPage = start
        if (panel(cell) == null || move?.let { panel(it.to) == null } == true) goTo(start, false)
    }

    fun nextMove(way: Way): PageMove? {
        val index = panels.indexOfFirst { it.at == cell }
        val destination = when {
            index < 0 -> null
            cell == drawerCell -> if (way == Way.UP) returnPage else null
            way == Way.DOWN -> drawerCell
            way.horizontal -> panels.getOrNull(index + way.sign)?.takeUnless { it is Panel.Drawer }?.at
            else -> null
        }
        return destination?.let { PageMove(it, way) }
    }

    fun goTo(to: Cell, animate: Boolean) {
        if (panel(to) == null) return
        val way = when {
            to == drawerCell -> Way.DOWN
            cell == drawerCell -> Way.UP
            panels.indexOf(panel(to)) < panels.indexOf(panel(cell)) -> Way.LEFT
            else -> Way.RIGHT
        }
        if (!animate || cell == to) {
            if (to == drawerCell && cell != to) returnPage = cell
            if (cell == drawerCell && cell != to) onLeftDrawer()
            cell = to
            move = null
            follow.position = 0f
            follow.target = 0f
        } else {
            if (move?.to != to) follow.position = 0f
            move = PageMove(to, way)
            follow.target = 1f
        }
    }

    fun arrive() { move?.let { goTo(it.to, false) } }

    /** Goes to the Agent page, from a block's "N more". */
    fun openAgent() { panels.firstOrNull { it is Panel.T3 }?.let { goTo(it.at, true) } }

    /** Goes to the My Day page. */
    fun openLor() { panels.firstOrNull { it is Panel.Lor }?.let { goTo(it.at, true) } }

    fun offsetOf(at: Cell, w: Int, h: Int): IntOffset? {
        val m = move ?: return if (cell == at) IntOffset.Zero else null
        val share = when (at) {
            cell -> -follow.position
            m.to -> 1f - follow.position
            else -> return null
        } * m.way.sign
        return if (m.way.horizontal) IntOffset((share * w).roundToInt(), 0) else IntOffset(0, (share * h).roundToInt())
    }

    val drawerShown get() = when {
        panel(cell) is Panel.Drawer -> 1f - follow.position
        move?.to?.let(::panel) is Panel.Drawer -> follow.position
        else -> 0f
    }

    fun underBar(h: Int, barPx: Int): Cell {
        val m = move ?: return cell
        if (m.way.horizontal) return if (follow.position < 0.5f) cell else m.to
        val y = -m.way.sign * follow.position * h
        return if (y > 0 || y + h < barPx) m.to else cell
    }
}

@Composable
fun SettlePages(grid: LauncherPages) {
    SettleFollow(grid.follow)
    LaunchedEffect(grid) {
        snapshotFlow { Triple(grid.follow.position, grid.follow.target, grid.follow.held) }.collect { (p, t, held) ->
            if (held || grid.move == null) return@collect
            if (p == 1f && t == 1f) grid.arrive()
            else if (p == 0f && t == 0f) grid.move = null
        }
    }
}

/**
 * The blocks that scroll vertically, where they are and whether they can scroll each way: a
 * vertical swipe that one of them can take is its own, not the grid's (the strategy's Shape).
 */
class GridScrolls {
    private val areas = HashMap<Any, Pair<LayoutCoordinates, (Offset, Way) -> Boolean>>()

    /** [scrolls] gets where the finger pressed within [at], in its px, and the way the grid would move. */
    fun put(key: Any, at: LayoutCoordinates, scrolls: (Offset, Way) -> Boolean) {
        areas[key] = at to scrolls
    }

    fun remove(key: Any) {
        areas.remove(key)
    }

    /** Whether a block under [at] takes a swipe that would move the grid [way]. */
    fun takes(at: Offset, way: Way): Boolean =
        areas.values.any { (c, scrolls) ->
            c.isAttached && c.boundsInRoot().let { b -> b.contains(at) && scrolls(at - b.topLeft, way) }
        }
}

/** Home's scrolling blocks, for a page drawn in a cell (the agent page) to report its own. */
val LocalGridScrolls = staticCompositionLocalOf<GridScrolls?> { null }

/** Reports this as a block that takes a vertical swipe while [scrolls] says it can scroll that way. */
fun Modifier.scrollsInGrid(scrolls: (Way) -> Boolean): Modifier = scrollsInGridAt { _, way -> !way.horizontal && scrolls(way) }

/**
 * Reports this as a block that takes a swipe pressed at a point of it (in its px) while [scrolls]
 * says what is there can scroll that way, sideways included: a widget's list, not the widget
 * around it (lor-r0f9), and a widget that scrolls sideways keeps its swipe from the pages (lor-3lm3).
 */
fun Modifier.scrollsInGridAt(scrolls: (Offset, Way) -> Boolean): Modifier = composed {
    val registry = LocalGridScrolls.current ?: return@composed Modifier
    val key = remember { Any() }
    DisposableEffect(registry, key) { onDispose { registry.remove(key) } }
    onGloballyPositioned { registry.put(key, it, scrolls) }
}

/** Reports [state]'s list as a block that takes a vertical swipe until it reaches its edge. */
fun Modifier.scrollsInGrid(state: ScrollableState): Modifier =
    scrollsInGrid { way -> listTakes(way, state.canScrollForward, state.canScrollBackward, reversed = false) }

/**
 * Whether a list that can scroll [forward] and [backward] takes a swipe that would move the grid
 * [way]. A [reversed] list (the drawer's search results, which run upward from the field) scrolls
 * forward toward its top, so it takes a finger going down forward.
 */
fun listTakes(way: Way, forward: Boolean, backward: Boolean, reversed: Boolean): Boolean =
    // A finger going up moves the grid down, and scrolls a list toward its end: forward, or backward when reversed.
    if ((way == Way.DOWN) != reversed) forward else backward

/** Whether a pull that would move the grid [way] on [panel] is the notification shade's: a finger going down on a Home page. */
internal fun opensShade(panel: Panel?, way: Way): Boolean = panel is Panel.Stack && way == Way.UP

/**
 * Follows [down]'s finger to its lift, taking its moves, and says whether it pulled the shade
 * open: lifted, not cancelled, [FollowMotion.SHADE_PULL_DP] or more below where it pressed. The
 * shade opens on the lift, so a tap that drifts down a little never opens it (lor-3lm3).
 */
private suspend fun AwaitPointerEventScope.awaitShadePull(down: PointerInputChange): Boolean {
    while (true) {
        val c = awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull { it.id == down.id } ?: return false
        if (!c.pressed) {
            if (c.isConsumed) return false
            c.consume()
            return FollowMotion.pullsShade((c.position.y - down.position.y) / density)
        }
        c.consume()
    }
}

/**
 * The finger on the grid, on home's root in the Initial pass as the drag is, measured where nothing
 * moves (the cells move with it). Past the touch slop it takes the axis the finger leans along
 * ([Way.ofSwipe]); a swipe a scrolling block can take, or one from the status bar ([topPx]: the
 * shade's), is left alone. A press while a move settles takes it from where it is, on its axis.
 */

internal fun Modifier.gridFinger(ui: HomeUi, haptics: HapticFeedback, openShade: () -> Unit, topPx: () -> Int): Modifier = pointerInput(ui, openShade) {
    val grid = ui.grid
    awaitEachGesture {
        val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        // Under an open menu (lor-fhk5) a press only closes it.
        if (ui.popovers.open != null) return@awaitEachGesture
        if (down.isConsumed || ui.folder != null || down.position.y < topPx()) return@awaitEachGesture
        // A held icon's pointer is the drag's (lor-znz1), a sheet over home takes its own swipes, and a
        // press that left a widget's resize frame open is inside it: the handle's, not a page turn or the shade.
        if (ui.drag.held != null || ui.widgetPicker != null || ui.resizing != null) return@awaitEachGesture
        val tracker = VelocityTracker()
        val first = awaitSlop(down, tracker, PointerEventPass.Initial) ?: return@awaitEachGesture
        val way = (first.position - down.position).let { Way.ofSwipe(it.x, it.y) } ?: return@awaitEachGesture
        val under = grid.move
        val move = if (under != null) {
            if (under.way.horizontal != way.horizontal) return@awaitEachGesture
            under
        } else {
            if (ui.scrolls.takes(down.position, way)) return@awaitEachGesture
            if (opensShade(grid.panel(grid.cell), way)) {
                first.consume()
                if (awaitShadePull(down)) openShade()
                return@awaitEachGesture
            }
            val next = grid.nextMove(way) ?: return@awaitEachGesture
            // The overview is of the Home pages: a swipe turns between them and goes nowhere else.
            if (ui.overview && (!way.horizontal || grid.panel(next.to) !is Panel.Stack)) return@awaitEachGesture
            next
        }
        val from = grid.cell
        val sizePx = (if (move.way.horizontal) size.width else size.height).toFloat()
        val finger = FollowFinger(
            grid.follow, sizePx, density, vertical = !move.way.horizontal,
            onTick = { haptics.performHapticFeedback(HapticFeedbackType.GestureThresholdActivate) },
            onCancel = { Log.d("LorMotion", "grid $from to ${move.to} cancelled at ${grid.follow.position}: stays") },
        ) { toOne, dpS ->
            // One line per release, which the emulator checks read (as the drawer's did, launcher polish 7.1).
            Log.d("LorMotion", "grid $from to ${move.to} let go at ${grid.follow.position} of ${(sizePx / density).toInt()} dp, $dpS dp/s: ${if (toOne) "goes" else "stays"}")
        }
        // Held before the move is set, so the settle never sees a move nobody has.
        grid.move = move
        followAlong(down, first, finger, tracker, PointerEventPass.Initial, move.way.horizontal, move.way.sign)
    }
}

/** Only the visible surface and its transition destination need a composition. */
@Composable
internal fun GridCells(grid: LauncherPages, cell: @Composable (Panel) -> Unit) {
    val shown = listOfNotNull(grid.panel(grid.cell), grid.move?.to?.let(grid::panel))
    ComposeLayout({
        shown.forEach { panel ->
            key(panel.at) {
                DisposableEffect(Unit) {
                    Log.d("LorGrid", "composed ${panel.at} ${panel.type}")
                    onDispose { Log.d("LorGrid", "left ${panel.at}") }
                }
                cell(panel)
            }
        }
    }) { measurables, constraints ->
        val w = constraints.maxWidth
        val h = constraints.maxHeight
        val placeables = measurables.map { it.measure(Constraints.fixed(w, h)) }
        layout(w, h) {
            placeables.forEachIndexed { i, p -> grid.offsetOf(shown[i].at, w, h)?.let { p.placeWithLayer(it) } }
        }
    }
}


/**
 * The system's bars and cutout, without the keyboard. Home's window is `adjustResize` (lor-sqfe),
 * so the keyboard arrives as an inset instead of panning the window: home pads by these, and only
 * a page with a field (the drawer, the agent page) pads by the keyboard too, so the grid and the
 * pages beside it stay where they are.
 */
val WindowInsets.Companion.bars: WindowInsets
    @Composable get() = systemBars.union(displayCutout)

/** Each launcher surface fills the screen between the system bars. */
fun Modifier.cellInsetsPadding(): Modifier = composed { windowInsetsPadding(WindowInsets.bars) }

/** A panel's type as the file writes it. */
val Panel.type: String
    get() = when (this) {
        is Panel.Stack -> "stack"
        is Panel.T3 -> "t3"
        is Panel.Drawer -> "drawer"
        is Panel.Lor -> "lor"
    }
