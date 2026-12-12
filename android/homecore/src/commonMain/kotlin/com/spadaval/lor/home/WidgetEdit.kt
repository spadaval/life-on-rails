package com.spadaval.lor.home

import kotlin.math.floor
import kotlin.math.roundToInt

/*
 * The `widget` block's edits (decision lor-9wlx, restored by lor-znz1) for the widget picker, a
 * widget's Resize and its Remove. Each is a pure function from the parsed file to the edited one
 * on the active layout, throwing a [LayoutError] whose message says why it refuses, as
 * AppPlacement.kt's do. No Android here, so the JVM tests reach all of it.
 *
 * Edits address a widget by its appWidgetId, not its place, so other edits don't move it.
 */

/** Why [removeWidget] refuses a page's only block: the file holds no stack without one. */
const val LAST_BLOCK = "it is this page's only block"

/**
 * Adds a widget block of [id], [provider] (`package/class`, `package/.Short` expanded) and [height]
 * (dp) to the stack at [at]: before its `apps` block, else last. Refuses an [id] the active layout
 * already holds, and a provider or height the file can't hold.
 */
fun LayoutFile.addWidget(at: Cell, id: Int, provider: String, height: Int): LayoutFile {
    val layout = current
    val stack = layout.panelAt(at) as? Panel.Stack ?: throw LayoutError(HOME_CHANGED)
    if (id < 1) throw LayoutError("a widget's id is a whole number from 1, got $id")
    if (layout.widgets.any { it.id == id }) throw LayoutError("widget $id is already on home")
    val full = StackBlock.Widget.provider(provider) ?: throw LayoutError("\"$provider\" is not package/class")
    checkHeight(height)
    val index = stack.blocks.indexOfFirst { it is StackBlock.Apps }.takeIf { it >= 0 } ?: stack.blocks.size
    val blocks = stack.blocks.toMutableList().apply { add(index, StackBlock.Widget(id, full, height)) }
    return withCurrent(layout.withPanel(stack.copy(blocks = blocks)))
}

/** Removes the widget [id]. A stack's only block stays: the file holds no stack without one. */
fun LayoutFile.removeWidget(id: Int): LayoutFile {
    val (layout, stack, index) = widget(id)
    if (stack.blocks.size == 1) throw LayoutError(LAST_BLOCK)
    return withCurrent(layout.withPanel(stack.copy(blocks = stack.blocks.filterIndexed { i, _ -> i != index })))
}

/**
 * Sets the widget [id]'s height to [height] dp. Setting the height it has changes nothing, so a
 * resize let go where it began writes nothing. The provider's limits are the caller's to apply;
 * this refuses only a height the file can't hold.
 */
fun LayoutFile.setWidgetHeight(id: Int, height: Int): LayoutFile {
    val (layout, stack, index) = widget(id)
    checkHeight(height)
    val w = stack.blocks[index] as StackBlock.Widget
    if (w.height == height) return this
    return withCurrent(layout.withPanel(stack.copy(blocks = stack.blocks.mapIndexed { i, b -> if (i == index) w.copy(height = height) else b })))
}

/** Why [addTimer] refuses a page that has one: a stack holds the Timer widget once. */
const val TIMER_THERE = "this page already has the Timer"

/**
 * Adds the Timer widget (lor-q5rj) to the stack at [at], where a picked widget goes: before its
 * `apps` block, else last. It is LoR's own block, so nothing is bound and no id is taken.
 */
fun LayoutFile.addTimer(at: Cell): LayoutFile {
    val layout = current
    val stack = layout.panelAt(at) as? Panel.Stack ?: throw LayoutError(HOME_CHANGED)
    if (!stack.takes(StackBlock.Timer.type)) throw LayoutError(TIMER_THERE)
    val index = stack.blocks.indexOfFirst { it is StackBlock.Apps }.takeIf { it >= 0 } ?: stack.blocks.size
    return withCurrent(layout.withPanel(stack.copy(blocks = stack.blocks.toMutableList().apply { add(index, StackBlock.Timer) })))
}

/** Takes the Timer widget off the stack at [at]. A stack's only block stays, as [removeWidget]'s. */
fun LayoutFile.removeTimer(at: Cell): LayoutFile {
    val layout = current
    val stack = layout.panelAt(at) as? Panel.Stack ?: throw LayoutError(HOME_CHANGED)
    if (StackBlock.Timer !in stack.blocks) throw LayoutError("the Timer isn't on this page")
    if (stack.blocks.size == 1) throw LayoutError(LAST_BLOCK)
    return withCurrent(layout.withPanel(stack.copy(blocks = stack.blocks - StackBlock.Timer)))
}

/**
 * Adds a LoR goal or habit block (lor-iwab) to the stack at [at], where a picked widget goes:
 * before its `apps` block, else last. Refuses one the stack already holds.
 */
fun LayoutFile.addPinned(at: Cell, block: StackBlock.Pinned): LayoutFile {
    val layout = current
    val stack = layout.panelAt(at) as? Panel.Stack ?: throw LayoutError(HOME_CHANGED)
    if (block in stack.blocks) throw LayoutError("this page already has that ${block.type}")
    val index = stack.blocks.indexOfFirst { it is StackBlock.Apps }.takeIf { it >= 0 } ?: stack.blocks.size
    return withCurrent(layout.withPanel(stack.copy(blocks = stack.blocks.toMutableList().apply { add(index, block) })))
}

/** Takes a goal or habit block off the stack at [at]. A stack's only block stays, as [removeWidget]'s. */
fun LayoutFile.removePinned(at: Cell, block: StackBlock.Pinned): LayoutFile {
    val layout = current
    val stack = layout.panelAt(at) as? Panel.Stack ?: throw LayoutError(HOME_CHANGED)
    if (block !in stack.blocks) throw LayoutError("that ${block.type} isn't on this page")
    if (stack.blocks.size == 1) throw LayoutError(LAST_BLOCK)
    return withCurrent(layout.withPanel(stack.copy(blocks = stack.blocks - block)))
}

/** The active layout, the stack holding the widget [id], and its index there. */
private fun LayoutFile.widget(id: Int): Triple<Layout, Panel.Stack, Int> {
    val layout = current
    for (p in layout.panels) {
        if (p !is Panel.Stack) continue
        val i = p.blocks.indexOfFirst { it is StackBlock.Widget && it.id == id }
        if (i >= 0) return Triple(layout, p, i)
    }
    throw LayoutError("widget $id isn't on home")
}

private fun Layout.withPanel(panel: Panel): Layout = copy(panels = panels.map { if (it.at == panel.at) panel else it })

private fun checkHeight(height: Int) {
    val h = StackBlock.Widget.HEIGHTS
    if (height !in h) throw LayoutError("a widget's height is ${h.first} to ${h.last} dp, got $height")
}

/**
 * A widget's sizes in dp (decision lor-9wlx), from its provider's sizes, which the caller turns
 * from px into dp. Pure, so the JVM tests reach it; a provider leaves a size it doesn't set at 0.
 */
object WidgetSize {
    /** A new widget's height: the provider's `minHeight`, held in the file's limits (40 to 2000 dp). */
    fun newHeight(minHeight: Float): Int = minHeight.roundToInt().coerceIn(StackBlock.Widget.HEIGHTS)

    /**
     * The heights a resize reaches: from `minResizeHeight` when it is set and below `minHeight`,
     * else `minHeight`, to the smaller of `maxResizeHeight` (when set) and the [panel]'s height,
     * each held in the file's limits. A cap below the floor gives the floor alone.
     */
    fun resizeRange(minHeight: Float, minResizeHeight: Float, maxResizeHeight: Float, panel: Float): IntRange {
        val h = StackBlock.Widget.HEIGHTS
        val low = (if (minResizeHeight > 0f && minResizeHeight < minHeight) minResizeHeight else minHeight).roundToInt().coerceIn(h)
        val cap = if (maxResizeHeight > 0f) minOf(maxResizeHeight, panel) else panel
        return low..floor(cap).toInt().coerceIn(h).coerceAtLeast(low)
    }

    /** How wide a widget is drawn in a [column] dp wide: the column, or `maxResizeWidth` when it is set and narrower. */
    fun width(column: Float, maxResizeWidth: Float): Float = if (maxResizeWidth > 0f && maxResizeWidth < column) maxResizeWidth else column
}
