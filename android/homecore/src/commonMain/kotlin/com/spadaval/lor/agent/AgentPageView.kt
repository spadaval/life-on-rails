package com.spadaval.lor.agent

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.spadaval.lor.lab.labAnchor
import com.spadaval.lor.lor.AgentQueueRows
import com.spadaval.lor.lor.Link
import com.spadaval.lor.lor.LorFlagCard
import com.spadaval.lor.lor.LorRows
import com.spadaval.lor.quicksend.CaptureMode
import com.spadaval.lor.t3.T3Thread
import com.spadaval.lor.t3.UserInput
import com.spadaval.lor.ui.Bad
import com.spadaval.lor.ui.BodyText
import com.spadaval.lor.ui.Cy
import com.spadaval.lor.ui.Field
import com.spadaval.lor.ui.GateCard
import com.spadaval.lor.ui.GateWait
import com.spadaval.lor.ui.More
import com.spadaval.lor.ui.Mute
import com.spadaval.lor.ui.Notice
import com.spadaval.lor.ui.OnOr
import com.spadaval.lor.ui.Or
import com.spadaval.lor.ui.Pill
import com.spadaval.lor.ui.Raised
import com.spadaval.lor.ui.Round
import com.spadaval.lor.ui.SectionCard
import com.spadaval.lor.ui.SectionHeader
import com.spadaval.lor.ui.SmallText
import com.spadaval.lor.ui.StaleBanner
import com.spadaval.lor.ui.StateFill
import com.spadaval.lor.ui.Txt
import com.spadaval.lor.ui.Type
import com.spadaval.lor.ui.Unseen
import com.spadaval.lor.ui.Veil
import com.spadaval.lor.ui.panel
import com.spadaval.lor.ui.selection

/*
 * The Agent page, the left-most page of home (lor-r36x): what T3 and the agent are doing, and
 * nothing of the day. What waits on you in T3 (approvals and questions), the turns
 * running now, the tasks given to the agent, and on the inner screen the other threads with the
 * chosen one open beside them. Today, LoR's flags, tasks and people are My Day's
 * (`lor/LorPanelView.kt`), so nothing shows on both.
 *
 * The page says one thing about T3 at most ([Gates.t3]): unpaired, refused or never reached, one
 * card with the one thing to do and nothing else; disconnected with threads to show, one banner
 * over them. No section says why it is empty. Drawn from [PanelUi]; the app's `AgentPage()` builds
 * it (lor-rgx4).
 */

/** The wide form's list is at most this wide; the chosen thread takes the rest. */
private val LIST_MAX = 420.dp

/** /device/home caps the queue before the page removes tasks already shown as flags. */
private const val QUEUE_LIMIT = 10

/**
 * The Agent page. Narrow, one column of cards. Wide (600 dp and up), that column as a list with the
 * Threads section under it, and the chosen thread open in its own card beside it.
 */
@Composable
fun AgentPage(ui: PanelUi, on: PanelActions, grid: InGrid = InGrid()) {
    // Held here, so a fold (which changes the form in place) keeps its place.
    val scroll = rememberScrollState()
    // A dark veil over the wallpaper, so the text reads on any wallpaper.
    BoxWithConstraints(Modifier.fillMaxSize().background(Veil).then(grid.insets)) {
        val t3 = ui.t3
        val gate = Gates.t3(t3)
        if (gate is PageGate.Blocked) {
            Gate(Gates.t3Copy(gate.state), busy = false, on)
            return@BoxWithConstraints
        }
        if (gate == PageGate.Loading) {
            GateWait("Connecting to T3…")
            return@BoxWithConstraints
        }
        val wide = maxWidth >= 600.dp
        val listWidth = minOf(LIST_MAX, maxWidth / 2)
        // The thread the wide form shows beside the list (lor-iabt): the one chosen, else the first
        // card's, else the most recently updated.
        val cards = AgentQueue.cards(t3.threads, t3.answered, ui.lor.now)
        val sections = AgentQueue.Sections(cards, t3.live && t3.loaded)
        val shown = if (wide) ThreadChoice.shown(t3.threads, cards, ui.chosen) else null
        val choose: ((T3Thread) -> Unit)? = if (wide) ({ on.choose(it.id) }) else null
        // The column ends at the keyboard (lor-sqfe: home's window doesn't pan), so a focused field,
        // an answer on a card or the reply box, sits above it.
        Row(Modifier.fillMaxSize().imePadding()) {
            Box(if (wide) Modifier.width(listWidth).fillMaxHeight() else Modifier.fillMaxSize()) {
                ScrollColumn(scroll, Modifier.fillMaxWidth(), bottom = 120.dp, grid) {
                    if (gate is PageGate.Stale) StaleBanner(Gates.banner(gate.since, ui.lor.now), retrying = false, on.retry)
                    if (ui.notice != null) Box(Modifier.labAnchor("agent-notice")) { Notice(ui.notice) }
                    SectionHeader(if (sections.count == null) "Last known requests" else "Needs you", sections.count?.toString())
                    if (sections.requests.isEmpty()) {
                        Unseen(if (sections.count == null) "Waiting for T3 to update." else "No approvals or questions.")
                    }
                    CardList(sections.requests, ui, on, choose, shown?.id)
                    val running = AgentQueue.running(t3.threads)
                    var showRunning by remember { mutableStateOf(false) }
                    if (running.isNotEmpty()) SectionCard("Running", running.size.toString()) {
                        RunningRows(running, ui, on, max = if (showRunning) null else 2, more = { showRunning = true }, choose = choose, chosen = shown?.id)
                    }
                    if (sections.failures.isNotEmpty()) {
                        var showFailures by remember { mutableStateOf(false) }
                        SectionHeader("Recent failures", sections.failures.size.toString())
                        val (shownFailures, hidden) = LorRows.cap(sections.failures, if (showFailures) null else 1)
                        CardList(shownFailures, ui, on, choose, shown?.id)
                        if (hidden > 0) More(hidden) { showFailures = true }
                    }
                    // LoR's queue for the agent, while LoR has been read: with none of it, the page is no less true.
                    val queue = agentQueueForAgentPage(ui.lor.home)
                    var showQueue by remember { mutableStateOf(false) }
                    val capped = ui.lor.home?.agentQueue.orEmpty().size >= QUEUE_LIMIT
                    if (queue.isNotEmpty() || capped) SectionCard("Delegated in LoR", queue.size.toString().takeUnless { capped }) {
                        AgentQueueRows(ui, on, queue, max = if (showQueue) null else 2, more = { showQueue = true })
                        if (capped) Link("All tasks in LoR") { on.openLor("/tasks", Tap.CARD) }
                    }
                    // Every other thread: beside the list it shows on the right, on the cover screen it opens in T3.
                    Threads(ThreadChoice.others(t3.threads, cards), shown?.id, ui.lor, choose ?: { on.openThread(it.id, Tap.CARD) })
                }
                // At the column's bottom-end corner (6.8: it floated mid-screen on the Fold), and
                // under the keyboard rather than over the field being typed in.
                CaptureButton(Modifier.align(Alignment.BottomEnd).padding(end = 16.dp, bottom = 18.dp), "Ask Agent") { on.capture(CaptureMode.ASK) }
            }
            if (wide) {
                ThreadColumn(
                    ui, on, shown, cards.firstOrNull { it.thread.id == shown?.id },
                    Modifier.weight(1f).fillMaxHeight().padding(start = 2.dp, end = 10.dp, top = 12.dp, bottom = 12.dp).panel(StateFill, Round.large).clip(Round.large),
                    grid,
                )
            }
        }
    }
}

/** LoR's agent queue for the Agent page: excludes tasks already shown under My Day's Needs you so a flagged+queued task appears on one page only. */
internal fun agentQueueForAgentPage(home: com.spadaval.lor.lor.LorHome?): List<com.spadaval.lor.lor.LorHome.AgentTask> {
    val flagged = home?.needsYou.orEmpty().mapTo(HashSet()) { it.id }
    return home?.agentQueue.orEmpty().filter { it.id !in flagged }
}

/** A page's full-page card: its words, and the action carried out ([GateAction]). */
@Composable
fun Gate(copy: GateCopy, busy: Boolean, on: PanelActions) {
    GateCard(copy.title, copy.body, copy.action, busy = busy) {
        when (copy.does) {
            GateAction.SETTINGS -> on.openSettings()
            GateAction.RETRY -> on.retry()
        }
    }
}

/** A column of a page that scrolls on its own; its scroll takes a vertical swipe until its edge, then home's grid moves (lor-qdmy). */
@Composable
fun ScrollColumn(scroll: ScrollState, modifier: Modifier, bottom: Dp, grid: InGrid, content: @Composable () -> Unit) {
    Column(modifier.fillMaxHeight().then(grid.scrolls(scroll, false)).verticalScroll(scroll).padding(top = 12.dp, bottom = bottom)) { content() }
}

/** A tap on the text selects the conversation on the inner screen and opens T3 on the cover. */
@Composable
private fun CardList(cards: List<T3Card>, ui: PanelUi, on: PanelActions, choose: ((T3Thread) -> Unit)?, chosen: String?) {
    cards.forEach { c ->
        key(c.key) {
            T3QueueCard(c, ui, on, selected = c.thread.id == chosen, onText = {
                if (choose == null) on.openThread(c.thread.id, Tap.CARD) else choose(c.thread)
            })
        }
    }
}

/** T3's running turns as rows, at most [max] then "N more" ([More]). In the wide form a row's tap [choose]s its thread. */
@Composable
internal fun RunningRows(
    running: List<T3Thread>,
    ui: PanelUi,
    on: PanelActions,
    max: Int? = null,
    more: (() -> Unit)? = null,
    choose: ((T3Thread) -> Unit)? = null,
    chosen: String? = null,
) {
    val (shown, hidden) = LorRows.cap(running, max)
    shown.forEach { t ->
        key(t.id) {
            if (choose != null) ThreadRow(t, t.id == chosen, ui.lor) { choose(t) }
            else RunningRow(t) { on.openThread(t.id, Tap.CARD) }
        }
    }
    if (hidden > 0) More(hidden, more)
}

/**
 * Home's `running` block: T3's turns running now, three then "N more". It stands alone in a stack,
 * so with nothing to list it says why in one line.
 */
@Composable
fun Running(ui: PanelUi, on: PanelActions, max: Int? = null, more: (() -> Unit)? = null) {
    val t3 = ui.t3
    val running = AgentQueue.running(t3.threads)
    val seen = t3.live && t3.loaded
    SectionHeader("Running", if (seen || running.isNotEmpty()) running.size.toString() else null)
    RunningRows(running, ui, on, max, more)
    if (running.isEmpty()) {
        Unseen(
            when (val s = t3.state) {
                ServiceState.Ready -> if (seen) "Nothing is running on T3." else "Connecting to T3…"
                null -> "Connecting to T3…"
                else -> Gates.t3Line(s)
            },
        )
    }
}

/**
 * Home's `needs-you` block: T3's approvals, questions and failures, then LoR's flags, with its
 * count; at most [max] cards, then "N more" ([More]), whose tap goes to the Agent page. It stands
 * alone in a stack, so it says in one line each which source it can't see ([AgentStates]). The
 * pages don't draw this: T3's cards are the Agent page's and LoR's flags are My Day's.
 */
@Composable
fun NeedsYou(ui: PanelUi, on: PanelActions, max: Int? = null, more: (() -> Unit)? = null) {
    val t3 = ui.t3
    val lor = ui.lor
    val home = lor.home
    val cards = AgentQueue.cards(t3.threads, t3.answered, home?.now ?: lor.now)
    val needs = home?.needsYou.orEmpty()
    val lorDown = lor.state?.takeIf { it != ServiceState.Ready }
    val t3Down = t3.state?.takeIf { it != ServiceState.Ready }
    val lorSource = when {
        lorDown != null -> AgentStates.Source.UNSEEN
        home != null && lor.current -> AgentStates.Source.SEEN
        else -> AgentStates.Source.READING
    }
    val t3Source = when {
        t3.live && t3.loaded -> AgentStates.Source.SEEN
        t3Down != null -> AgentStates.Source.UNSEEN
        else -> AgentStates.Source.READING
    }
    // A number once both sources are read, or whenever something is listed; with nothing
    // listed and a source not yet seen, none: "0" would claim what the block can't know.
    val count = cards.size + needs.size
    val whole = lorSource == AgentStates.Source.SEEN && t3Source == AgentStates.Source.SEEN
    SectionHeader("Needs you", if (whole || count > 0) count.toString() else null)
    val items = cards.map { c -> c.key to @Composable { T3QueueCard(c, ui, on) } } +
        // LoR's flags greyed while they aren't current (launcher polish 3.3's rule); T3's cards are live.
        needs.map { "lor:${it.id}" to @Composable { Box(Modifier.alpha(if (lorSource == AgentStates.Source.SEEN) 1f else 0.6f)) { LorFlagCard(lor, on, it) } } }
    val (shown, hidden) = LorRows.cap(items, max)
    shown.forEach { (k, card) -> key(k) { card() } }
    if (hidden > 0) More(hidden, more)
    AgentStates.notes(lorSource, t3Source, cards.size, needs.size).forEach { note ->
        when (note) {
            AgentStates.Note.ALL_CLEAR -> {
                val h = home!!
                Column(Modifier.padding(horizontal = 14.dp, vertical = 6.dp)) {
                    Text("All clear.", style = BodyText)
                    Text(AgentStates.next(h.day.events, h.now, h.zone), style = SmallText, modifier = Modifier.padding(top = 2.dp))
                }
            }
            AgentStates.Note.LOR_UNSEEN -> Unseen(Gates.lorLine(lorDown ?: ServiceState.Offline))
            AgentStates.Note.T3_UNSEEN -> Unseen(Gates.t3Line(t3Down ?: ServiceState.Offline))
        }
    }
}

// ---- T3 ----

@Composable
private fun RunningRow(thread: T3Thread, open: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clickable(onClickLabel = "Open in T3", onClick = open)
            .padding(horizontal = 18.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(6.dp).background(Cy, CircleShape))
        Text(thread.title, style = BodyText, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f).padding(start = 10.dp))
        Text(thread.projectTitle, style = SmallText, maxLines = 1, modifier = Modifier.padding(start = 8.dp))
    }
}

/**
 * A T3 card. [onText] selects the conversation on the inner screen or opens it on the cover.
 * [selected] draws the selection. [expanded] opens a question's choices from the start
 * (the thread column, which shows what the thread waits on in full).
 */
@Composable
fun T3QueueCard(card: T3Card, ui: PanelUi, on: PanelActions, selected: Boolean = false, onText: (() -> Unit)? = null, expanded: Boolean = false) {
    val t3 = ui.t3
    val live = t3.live && t3.loaded
    val busy = card.key in t3.busy
    val ready = live && !busy
    var open by remember(card.key) { mutableStateOf(expanded) }
    val color = if (card.kind == T3Card.Kind.FAILED) Bad else Or
    val detail = t3.failures[card.key] ?: card.detail
    // Anchors for the lab's gesture scripts; the thread column's copy of a card has its own.
    val anchor = (if (expanded) "waits:" else "card:") + card.thread.id
    QueueCard(
        tile = "T3", tileColor = Raised, tileLabel = if (card.request?.source == null) "Open in T3" else "Open parent conversation in T3",
        onTile = { on.openThread(card.thread.id, Tap.ICON) }, minTextWidth = 150.dp,
        kind = card.kind.label, kindColor = color, where = card.project, title = card.title,
        detail = detail, detailColor = if (card.key in t3.failures) Bad else Mute,
        below = if (card.kind == T3Card.Kind.QUESTION && open) ({ Choices(card, on, live, busy, anchor) }) else null,
        onText = onText, textLabel = "Show the thread", selected = selected, anchor = anchor,
    ) {
        when (card.kind) {
            T3Card.Kind.APPROVAL -> {
                Box(Modifier.labAnchor("$anchor/deny")) { Pill("Deny", enabled = ready) { on.deny(card) } }
                // The summary has neither exact command nor target. Thread prose is not proof.
                Box(Modifier.labAnchor("$anchor/review")) {
                    Pill("Review in T3", primary = true) { on.openThread(card.request!!.threadId, Tap.CARD) }
                }
            }
            T3Card.Kind.QUESTION -> Box(Modifier.labAnchor("$anchor/answer")) { Pill(if (open) "Close" else "Answer", primary = !open) { open = !open } }
            T3Card.Kind.FAILED -> Pill("Open") { on.openThread(card.thread.id, Tap.CARD) }
        }
    }
}

/**
 * A question's choices, read when they open and again after each reconnect ([PanelActions.questions]);
 * what was chosen survives the reread. Answers follow T3's rules ([UserInput]).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Choices(card: T3Card, on: PanelActions, live: Boolean, busy: Boolean, anchor: String) {
    val request = card.request!!
    val read = on.questions(request, live)
    var drafts by remember(request.requestId) { mutableStateOf(emptyMap<String, UserInput.Draft>()) }
    Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        val list = read?.value
        when {
            read == null -> Text(if (live) "Reading the question…" else "Waiting for T3…", style = SmallText)
            list == null -> Text("Can't read the question: ${read.error}", style = SmallText)
            list.isEmpty() -> Text("The question isn't in the thread. Open it in T3.", style = SmallText)
            else -> {
                // A question with a starting answer has it until something is chosen or typed.
                val seeded = UserInput.seed(list, drafts)
                list.forEachIndexed { qi, q ->
                    Text(q.question, style = BodyText)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        q.options.forEachIndexed { oi, o ->
                            Box(Modifier.labAnchor("$anchor/q$qi/o$oi")) {
                                Pill(o.label, primary = UserInput.isSelected(q, seeded[q.id], o.answer)) {
                                    drafts = seeded + (q.id to UserInput.toggle(q, seeded[q.id], o.answer))
                                }
                            }
                        }
                    }
                    for (option in q.options) {
                        if (option.description.isNotBlank() && UserInput.isSelected(q, seeded[q.id], option.answer)) {
                            Text("${option.label} · ${option.description}", style = SmallText)
                        }
                    }
                    if (q.allowCustomAnswer) {
                        Field(seeded[q.id]?.custom.orEmpty(), "Or type an answer") { drafts = seeded + (q.id to UserInput.setCustom(q, seeded[q.id], it)) }
                    }
                }
                val answers = UserInput.build(list, seeded)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    Box(Modifier.labAnchor("$anchor/send")) {
                        Pill(if (busy) "…" else "Send answer", primary = true, enabled = live && !busy && answers != null) { on.answer(card, answers!!) }
                    }
                }
            }
        }
    }
}

// ---- Shared parts ----

@Composable
internal fun QueueCard(
    tile: String,
    tileColor: Color,
    tileLabel: String,
    onTile: () -> Unit,
    kind: String,
    kindColor: Color,
    where: String,
    title: String,
    detail: String?,
    detailColor: Color = Mute,
    below: (@Composable () -> Unit)? = null,
    onText: (() -> Unit)? = null,
    textLabel: String = tileLabel,
    selected: Boolean = false,
    anchor: String? = null,
    minTextWidth: Dp = 100.dp,
    actions: @Composable () -> Unit,
) {
    Column(
        Modifier
            .then(if (anchor != null) Modifier.labAnchor(anchor) else Modifier)
            .padding(horizontal = 10.dp, vertical = 4.dp)
            .fillMaxWidth()
            .panel(StateFill)
            .then(if (selected) Modifier.selection(Round.medium) else Modifier)
            .padding(start = 8.dp, end = 10.dp, top = 8.dp, bottom = 8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier
                    // A 48 dp touch target around the 32 dp tile (3.6's critique).
                    .minimumInteractiveComponentSize()
                    // 32 dp, wider and taller when a large font needs it, so "LoR" is never clipped.
                    .widthIn(min = 32.dp)
                    .heightIn(min = 32.dp)
                    .background(tileColor, Round.small)
                    .clip(Round.small)
                    .clickable(role = Role.Button, onClickLabel = tileLabel, onClick = onTile)
                    .semantics { contentDescription = tileLabel }
                    .padding(horizontal = 4.dp),
                contentAlignment = Alignment.Center,
            ) { Text(tile, style = Type.label.copy(color = Txt), maxLines = 1, softWrap = false) }
            BesideOrUnder(Modifier.weight(1f), minTextWidth) {
                Column(
                    Modifier
                        .then(if (onText != null) Modifier.clickable(onClickLabel = textLabel, onClick = onText) else Modifier)
                        .padding(horizontal = 10.dp),
                ) {
                    Text(
                        buildString { append(kind); append(" · "); append(where) },
                        style = SmallText.copy(color = kindColor),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(title, style = BodyText, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    detail?.let { Text(it, style = SmallText.copy(color = detailColor), maxLines = 2, overflow = TextOverflow.Ellipsis) }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) { actions() }
            }
        }
        below?.invoke()
    }
}

/**
 * A card's text and its actions: side by side while that leaves the text at least [minWidth] times the
 * font scale, else the actions under the text at its end, so a large font or a narrow cell
 * (a block in a stack) never squeezes the text into a column a word wide.
 */
@Composable
private fun BesideOrUnder(modifier: Modifier, minWidth: Dp, content: @Composable () -> Unit) {
    val minText = minWidth * LocalDensity.current.fontScale
    Layout(content, modifier) { measurables, constraints ->
        val (text, actions) = measurables
        val loose = constraints.copy(minWidth = 0, minHeight = 0)
        val a = actions.measure(loose)
        val width = constraints.maxWidth
        if (width - a.width >= minText.roundToPx()) {
            val t = text.measure(loose.copy(minWidth = width - a.width, maxWidth = width - a.width))
            val h = maxOf(t.height, a.height)
            layout(width, h) {
                t.placeRelative(0, (h - t.height) / 2)
                a.placeRelative(width - a.width, (h - a.height) / 2)
            }
        } else {
            val t = text.measure(loose.copy(minWidth = width, maxWidth = width))
            layout(width, t.height + a.height) {
                t.placeRelative(0, 0)
                a.placeRelative(width - a.width, t.height)
            }
        }
    }
}

/**
 * The page's capture button, at its bottom-end corner: it opens the Quick Capture sheet. A paper
 * plane on amber on the Agent page (Ask Agent), a plus on My Day (a task).
 */
@Composable
fun CaptureButton(modifier: Modifier, label: String, plus: Boolean = false, onClick: () -> Unit) {
    Box(
        modifier
            .size(56.dp)
            .shadow(8.dp, Round.large, ambientColor = Color.Black, spotColor = Color.Black)
            .background(Or, Round.large)
            .clip(Round.large)
            .clickable(role = Role.Button, onClickLabel = label, onClick = onClick)
            .labAnchor("capture")
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(Modifier.size(20.dp)) {
            val w = size.width
            val h = size.height
            if (plus) {
                val line = 2.5.dp.toPx()
                drawLine(OnOr, androidx.compose.ui.geometry.Offset(w / 2, 0.08f * h), androidx.compose.ui.geometry.Offset(w / 2, 0.92f * h), line, StrokeCap.Round)
                drawLine(OnOr, androidx.compose.ui.geometry.Offset(0.08f * w, h / 2), androidx.compose.ui.geometry.Offset(0.92f * w, h / 2), line, StrokeCap.Round)
            } else {
                val plane = Path().apply {
                    moveTo(0.1f * w, 0.1f * h); lineTo(0.95f * w, 0.5f * h); lineTo(0.1f * w, 0.9f * h); lineTo(0.22f * w, 0.5f * h); close()
                }
                drawPath(plane, OnOr)
            }
        }
    }
}
