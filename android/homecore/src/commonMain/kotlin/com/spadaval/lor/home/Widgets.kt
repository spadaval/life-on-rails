package com.spadaval.lor.home

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.spadaval.lor.lab.labAnchor
import com.spadaval.lor.ui.DismissColors
import com.spadaval.lor.ui.Or
import com.spadaval.lor.ui.QuietButton
import com.spadaval.lor.ui.Round
import com.spadaval.lor.ui.Scrim
import com.spadaval.lor.ui.StateFill
import com.spadaval.lor.ui.TouchTarget
import com.spadaval.lor.ui.Txt
import com.spadaval.lor.ui.Type
import com.spadaval.lor.ui.Well
import com.spadaval.lor.ui.framedPanel
import com.spadaval.lor.ui.panel
import kotlin.math.roundToInt

/*
 * Android widgets on home (lor-r0f9; the menu, the resize frame and the picker restored by
 * lor-znz1 after the Home pages rewrite dropped them): the `widget` block (decision lor-9wlx) with
 * its menu and resize frame, the note for a widget that is gone, and the picker sheet the
 * overview's Widgets opens, which offers LoR's own Timer widget first (lor-q5rj). The bind and configure flow runs in [HomeActivity], which gets the
 * activity results; the pure edits are WidgetEdit.kt's.
 *
 * Borrowed, as lor-sbth's decision note records (read 2026-11-07, ideas only, no code copied):
 * - Kvaesitso (github.com/MM2-0/Kvaesitso, GPL-3.0): one AppWidgetHost for the process, listening
 *   while home is on screen (`ui/base/AppWidgetHost.kt`); each widget view made with the
 *   application context in an AndroidView and told its size with `updateAppWidgetSize(SizeF)`
 *   (`launcher/widgets/external/AppWidgetHost.kt`); the bind and configure flow
 *   (`sheets/WidgetPickerSheet.kt`); the height in dp at the column's width, resized within the
 *   provider's limits (`sheets/ConfigureWidgetSheet.kt`); the note with Remove for a widget that
 *   can't be drawn (`launcher/widgets/external/AppWidget.kt`).
 * - Launcher3 as Lawnchair carries it (Apache-2.0): host id 1024, listening with the activity
 *   (`widget/LauncherWidgetHolder.java`); the long press found without taking the widget's taps
 *   (`CheckLongPressHelper.java`, `LauncherAppWidgetHostView.onInterceptTouchEvent`); the sweep
 *   of ids no layout names (`model/DatabaseHelper.java`'s `removeGhostWidgets`); Settings only
 *   for a reconfigurable widget (`WIDGET_FEATURE_RECONFIGURABLE`).
 * Widgets keep their own colours (DESIGN.md has no Material You palette to map them to).
 */

/** While a resize frame is up, a press outside it closes it, and does nothing else. */
internal fun Modifier.closeResizeOutside(ui: HomeUi): Modifier = pointerInput(ui) {
    awaitEachGesture {
        val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        if (ui.resizing != null && ui.resizeFrame?.contains(down.position) != true) {
            ui.resizing = null
            down.consume()
        }
    }
}

/**
 * A `widget` block (decision lor-9wlx): the widget at its column's width, or at its provider's
 * `maxResizeWidth` centred when that is narrower, and at the block's height, told its size when
 * either changes. A long press opens its menu: Resize, Settings (a reconfigurable widget's) and
 * Remove; while locked (decision lor-73li) the menu has no Resize or Remove. [panelHeight] (dp)
 * caps a resize. A widget whose provider is gone draws a note.
 */
@Composable
internal fun WidgetBlock(block: StackBlock.Widget, panelHeight: Float, ui: HomeUi, home: HomeContext) {
    val platform = home.actions
    // Looked up again when the app list changes, so an app turned off or on shows at once.
    val info = remember(block.id, block.provider, home.apps) { platform.widget(block.id, block.provider) }
    val locked = home.locked
    if (info == null) return GoneWidget(block, home, locked)
    val density = LocalDensity.current.density
    fun dp(px: Int) = px / density
    val label = info.label
    val reconfigurable = info.reconfigurable
    val canResize = widgetCanResize(locked, info)
    val resizing = ui.resizing == block.id && canResize
    val range = WidgetSize.resizeRange(dp(info.minHeight), dp(info.minResizeHeight), dp(info.maxResizeHeight), panelHeight)
    // The frame's height while a finger has its handle; the file's otherwise.
    var dragged by remember { mutableFloatStateOf(block.height.toFloat()) }
    val height = if (resizing) dragged else block.height.toFloat()
    val menu = rememberFloatingMenu(ui)
    val hasMenu = !locked || reconfigurable
    BoxWithConstraints(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp)) {
        val width = WidgetSize.width(maxWidth.value, dp(info.maxResizeWidth))
        // Where the widget is, which its menu points at (lor-fhk5).
        val spot = remember { IconSpot() }
        Box(Modifier.align(Alignment.TopCenter).size(width.dp, height.dp).iconSpot(spot).labAnchor("widget:$label")) {
            val press = remember { WidgetPress() }
            platform.WidgetView(block, info, width, if (hasMenu) ({ menu.open = true }) else null, press, Modifier.fillMaxSize())
            if (resizing) {
                BackHandler { ui.resizing = null }
                Box(
                    Modifier.matchParentSize().border(1.5.dp, Or.copy(alpha = 0.85f), Round.medium)
                        .onGloballyPositioned { ui.resizeFrame = it.boundsInRoot() },
                )
                // The handle, on the frame's bottom edge: it follows the finger within the provider's
                // limits and writes the height when let go, with Undo.
                Box(
                    Modifier.align(Alignment.BottomCenter).size(96.dp, TouchTarget)
                        .labAnchor("widget-resize")
                        .semantics { contentDescription = "Resize $label" }
                        .pointerInput(block.id) {
                            detectVerticalDragGestures(
                                onDragStart = { dragged = block.height.toFloat() },
                                onDragEnd = { resize(block, dragged.roundToInt(), ui, home) },
                                onDragCancel = { ui.resizing = null },
                            ) { change, dy ->
                                change.consume()
                                dragged = (dragged + dy / density).coerceIn(range.first.toFloat(), range.last.toFloat())
                            }
                        },
                    contentAlignment = Alignment.BottomCenter,
                ) {
                    Box(Modifier.padding(bottom = 6.dp).size(44.dp, 5.dp).background(Or, Round.pill))
                }
            }
            if (menu.open) {
                // It points at the finger and rings the widget: a tall widget leaves no room beside its box.
                val box = { spot.bounds()?.toBounds() }
                Popover(ui.popovers, { press.at() ?: box() }, { menu.open = false }, PopoverRing.BOX, source = box) {
                    if (canResize) PopoverItem("Resize") {
                        menu.open = false
                        dragged = block.height.toFloat()
                        ui.resizing = block.id
                    }
                    if (reconfigurable) PopoverItem("Settings") {
                        menu.open = false
                        home.actions.widgetSettings(block.id)
                    }
                    if (!locked) PopoverItem("Remove") {
                        menu.open = false
                        home.actions.edit("$label is off home.") { it.removeWidget(block.id) }
                    }
                }
            }
        }
    }
}

/**
 * The Timer widget (lor-q5rj): LoR's `timer` block, drawn by the platform as its other blocks are.
 * A long press on its card, off its buttons, opens a menu with Remove, as an Android widget's does;
 * not while home is locked (decision lor-73li). The picker adds it and takes it off too.
 */
@Composable
internal fun TimerWidget(at: Cell, ui: HomeUi, home: HomeContext) {
    val menu = rememberFloatingMenu(ui)
    val spot = remember { IconSpot() }
    val haptics = LocalHapticFeedback.current
    val locked = home.locked
    Box(
        Modifier.iconSpot(spot).labAnchor("widget:Timer").then(
            if (locked) Modifier else Modifier.pointerInput(Unit) {
                detectTapGestures(onLongPress = {
                    haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                    menu.open = true
                })
            },
        ),
    ) {
        home.actions.LorBlock(StackBlock.Timer, ui.grid)
        if (menu.open) {
            val box = { spot.bounds()?.toBounds() }
            Popover(ui.popovers, box, { menu.open = false }, PopoverRing.BOX) {
                PopoverItem("Remove") {
                    menu.open = false
                    home.actions.edit("Timer is off home.") { it.removeTimer(at) }
                }
            }
        }
    }
}

/**
 * A LoR goal or habit on Home (lor-iwab), drawn by the platform as LoR's other blocks are. A long
 * press off its buttons opens a menu with Remove, as the Timer widget's does; not while Home is
 * locked. One whose goal or habit LoR no longer lists offers Remove in place.
 */
@Composable
internal fun PinnedWidget(block: StackBlock.Pinned, at: Cell, ui: HomeUi, home: HomeContext) {
    val menu = rememberFloatingMenu(ui)
    val spot = remember { IconSpot() }
    val haptics = LocalHapticFeedback.current
    val locked = home.locked
    val what = if (block is StackBlock.Goal) "The goal" else "The habit"
    val remove = if (locked) null else ({ home.actions.edit("$what is off home.") { it.removePinned(at, block) } })
    Box(
        Modifier.iconSpot(spot).labAnchor("widget:${block.type}:${block.id}").then(
            if (locked) Modifier else Modifier.pointerInput(block) {
                detectTapGestures(onLongPress = {
                    haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                    menu.open = true
                })
            },
        ),
    ) {
        home.actions.LorBlock(block, ui.grid, remove)
        if (menu.open && remove != null) {
            val box = { spot.bounds()?.toBounds() }
            Popover(ui.popovers, box, { menu.open = false }, PopoverRing.BOX) {
                PopoverItem("Remove") {
                    menu.open = false
                    remove()
                }
            }
        }
    }
}

/** Whether a widget's menu offers vertical Resize: only while Home is unlocked and its provider allows vertical resizing. */
internal fun widgetCanResize(locked: Boolean, facts: WidgetFacts): Boolean = !locked && facts.resizableVertically

/** Writes the widget's new [height], drawn at once while the write lands; a height unchanged writes nothing. */
private fun resize(block: StackBlock.Widget, height: Int, ui: HomeUi, home: HomeContext) {
    ui.resizing = null
    val now = home.file ?: return
    val next = try {
        now.setWidgetHeight(block.id, height)
    } catch (e: LayoutError) {
        return home.actions.refused(e.message ?: "it can't be that tall")
    }
    if (next == now) return
    home.drag.landing = next
    home.actions.edit("Widget resized.", after = { home.drag.landing = null }) { file ->
        if (file != now) throw LayoutError(HOME_CHANGED)
        next
    }
}

/**
 * A widget whose provider is gone (decision lor-9wlx): a note at its height, naming its app, with
 * Remove, which takes the block out of the file (refused, as any Remove is, when it is the stack's
 * only block). Not while locked.
 */
@Composable
private fun GoneWidget(block: StackBlock.Widget, home: HomeContext, locked: Boolean) {
    val platform = home.actions
    val app = remember(block.provider) { platform.appLabel(block.provider) }
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp).height(block.height.dp)
            .panel(StateFill).padding(start = 14.dp, end = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text("$app's widget isn't available.", style = Type.body.copy(color = Txt), maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("Its app is gone or turned off.", style = Type.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (!locked) QuietButton(
            onClick = { home.actions.edit("$app's widget is off home.") { it.removeWidget(block.id) } },
            colors = DismissColors,
        ) { Text("Remove") }
    }
}

/**
 * The widget picker (lor-r0f9), opened by the overview's Widgets (lor-znz1): a sheet over home
 * (DESIGN.md's Elevation & Depth: a framed face over a dim, with the float shadow) of the main
 * profile's widget providers, grouped by app. A choice closes it and the overview, and asks the
 * platform to add the widget to the Home page [at] ([HomeActions.addWidget]): the block is written
 * only once Android has bound it and its set-up screen, if it has one, came back done.
 */
@Composable
internal fun WidgetPicker(at: Cell, home: HomeContext, close: () -> Unit) {
    BackHandler(onBack = close)
    val platform = home.actions
    val density = LocalDensity.current.density
    val apps by produceState<List<PickerApp>?>(null, platform) {
        value = platform.widgetProviders((PREVIEW_W * density).roundToInt(), (PREVIEW_H * density).roundToInt(), density)
    }
    Box(
        Modifier.fillMaxSize().background(Scrim)
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = close),
    ) {
        Column(
            Modifier.align(Alignment.BottomCenter).safeDrawingPadding().padding(8.dp).widthIn(max = 560.dp).fillMaxWidth().fillMaxHeight(0.8f)
                .shadow(8.dp, Round.large, ambientColor = Color.Black, spotColor = Color.Black)
                .framedPanel()
                .labAnchor("widget-picker")
                .swallowTaps()
                .padding(vertical = 16.dp),
        ) {
            Text("ADD A WIDGET", style = Type.title, modifier = Modifier.padding(horizontal = 20.dp))
            val list = apps
            Box(Modifier.weight(1f).fillMaxWidth().padding(top = 12.dp)) {
                // LoR's own widget first: it needs no host, so it is there while Android's are still read.
                val hasTimer = (home.file?.current?.panelAt(at) as? Panel.Stack)?.blocks?.contains(StackBlock.Timer) == true
                LazyColumn(Modifier.fillMaxSize()) {
                    item(key = "app:lor") {
                        Text("LIFE ON RAILS", style = Type.label, modifier = Modifier.padding(start = 20.dp, end = 20.dp, top = 2.dp, bottom = 4.dp))
                    }
                    item(key = "lor:timer") {
                        Row(
                            Modifier.fillMaxWidth().padding(horizontal = 8.dp).heightIn(min = TouchTarget)
                                .clip(Round.small)
                                .clickable(role = Role.Button) {
                                    close()
                                    home.ui.overview = false
                                    if (hasTimer) home.actions.edit("Timer is off home.") { it.removeTimer(at) }
                                    else home.actions.edit("Timer is on home.") { it.addTimer(at) }
                                }
                                .labAnchor("widget-pick:Timer")
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(Modifier.size(PREVIEW_W.dp, PREVIEW_H.dp).background(Well, Round.small), contentAlignment = Alignment.Center) {
                                Text("0m 00s", style = Type.headline.copy(color = Or))
                            }
                            Column(Modifier.weight(1f).padding(start = 14.dp)) {
                                Text("Timer", style = Type.body, maxLines = 1)
                                Text(if (hasTimer) "On this page. Tap to take it off." else "Start, pause, switch and stop LoR's timer", style = Type.bodySmall)
                            }
                        }
                    }
                    // A goal or habit of LoR's, with its timing or logging action (lor-iwab), from LoR's last reply.
                    val focus = home.actions.lor.value.home?.focus
                    val pinned = (home.file?.current?.panelAt(at) as? Panel.Stack)?.blocks.orEmpty().filterIsInstance<StackBlock.Pinned>().toSet()
                    if (focus == null) item(key = "lor:none") {
                        Text("LoR's goals and habits show here once LoR has been read.", style = Type.bodySmall, modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp))
                    } else {
                        val rows = focus.goals.map { StackBlock.Goal(it.id) to it.title } + focus.habits.map { StackBlock.Habit(it.id) to it.title }
                        items(rows, key = { (b, _) -> "lor:${b.type}:${b.id}" }) { (b, title) ->
                            val here = b in pinned
                            val kind = if (b is StackBlock.Goal) "Goal" else "Habit"
                            Row(
                                Modifier.fillMaxWidth().padding(horizontal = 8.dp).heightIn(min = TouchTarget)
                                    .clip(Round.small)
                                    .clickable(role = Role.Button) {
                                        close()
                                        home.ui.overview = false
                                        if (here) home.actions.edit("$title is off home.") { it.removePinned(at, b) }
                                        else home.actions.edit("$title is on home.") { it.addPinned(at, b) }
                                    }
                                    .labAnchor("widget-pick:${b.type}:${b.id}")
                                    .padding(horizontal = 12.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Box(Modifier.size(PREVIEW_W.dp, PREVIEW_H.dp).background(Well, Round.small), contentAlignment = Alignment.Center) {
                                    Text(kind.uppercase(), style = Type.label.copy(color = Or))
                                }
                                Column(Modifier.weight(1f).padding(start = 14.dp)) {
                                    Text(title, style = Type.body, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                    Text(
                                        when {
                                            here -> "On this page. Tap to take it off."
                                            b is StackBlock.Goal -> "Its week against its target, with Start"
                                            else -> "Its progress and 28 days, with Did it"
                                        },
                                        style = Type.bodySmall,
                                    )
                                }
                            }
                        }
                    }
                    when {
                        list == null -> item(key = "reading") { Text("Reading the widgets…", style = Type.bodySmall, modifier = Modifier.padding(horizontal = 20.dp, vertical = 12.dp)) }
                        list.isEmpty() -> item(key = "none") { Text("No app offers a widget.", style = Type.bodySmall, modifier = Modifier.padding(horizontal = 20.dp, vertical = 12.dp)) }
                        else -> {
                        list.forEach { app ->
                            item(key = "app:${app.widgets.first().info.packageName}") {
                                Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 20.dp, top = 14.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                                    app.icon?.let { Image(it, contentDescription = null, modifier = Modifier.size(22.dp)) }
                                    Text(app.label.uppercase(), style = Type.label, modifier = Modifier.padding(start = if (app.icon != null) 10.dp else 0.dp), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                            }
                            items(app.widgets, key = { it.info.provider }) { w ->
                                Row(
                                    Modifier.fillMaxWidth().padding(horizontal = 8.dp).heightIn(min = TouchTarget)
                                        .clip(Round.small)
                                        .clickable(role = Role.Button) {
                                            close()
                                            home.ui.overview = false
                                            home.actions.addWidget(at, w.info)
                                        }
                                        .labAnchor("widget-pick:${w.label}")
                                        .padding(horizontal = 12.dp, vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Box(Modifier.size(PREVIEW_W.dp, PREVIEW_H.dp).background(Well, Round.small), contentAlignment = Alignment.Center) {
                                        w.image?.let { Image(it, contentDescription = null, contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize().padding(4.dp)) }
                                    }
                                    Column(Modifier.weight(1f).padding(start = 14.dp)) {
                                        Text(w.label, style = Type.body, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                        Text("${w.minWidth} × ${w.minHeight} dp", style = Type.bodySmall)
                                    }
                                }
                            }
                        }
                        }
                    }
                }
            }
            Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 20.dp, top = 12.dp), horizontalArrangement = Arrangement.End) {
                QuietButton(onClick = close, colors = DismissColors) { Text("Cancel") }
            }
        }
    }
}

private const val PREVIEW_W = 96
private const val PREVIEW_H = 72
