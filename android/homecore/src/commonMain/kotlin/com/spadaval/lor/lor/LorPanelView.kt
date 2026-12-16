package com.spadaval.lor.lor

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.saveable.rememberSaveable
import com.spadaval.lor.home.DaySection
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import com.spadaval.lor.agent.Gate
import com.spadaval.lor.agent.Gates
import com.spadaval.lor.agent.InGrid
import com.spadaval.lor.agent.LorUi
import com.spadaval.lor.agent.PageGate
import com.spadaval.lor.agent.PanelActions
import com.spadaval.lor.agent.PanelUi
import com.spadaval.lor.agent.ScrollColumn
import com.spadaval.lor.agent.ServiceState
import com.spadaval.lor.agent.Tap
import com.spadaval.lor.agent.TaskWrite
import com.spadaval.lor.lab.labAnchor
import com.spadaval.lor.ui.Bad
import com.spadaval.lor.ui.BodyText
import com.spadaval.lor.ui.Cy
import com.spadaval.lor.ui.Dim
import com.spadaval.lor.ui.Edge
import com.spadaval.lor.ui.GateWait
import com.spadaval.lor.ui.MenuItem
import com.spadaval.lor.ui.More
import com.spadaval.lor.ui.Notice
import com.spadaval.lor.ui.Or
import com.spadaval.lor.ui.Raised
import com.spadaval.lor.ui.Round
import com.spadaval.lor.ui.SectionCard
import com.spadaval.lor.ui.SectionHeader
import com.spadaval.lor.ui.SmallText
import com.spadaval.lor.ui.StaleBanner
import com.spadaval.lor.ui.Txt
import com.spadaval.lor.ui.Type
import com.spadaval.lor.ui.Unreachable
import com.spadaval.lor.ui.Unseen
import com.spadaval.lor.ui.Veil

/*
 * My Day and the app's Today share timer controls, goals, habits, recent sessions and owner tasks.
 * At 600 dp the agenda sits beside the timer and goals beside habits. Time and Goals open the
 * longer lists in the app. Tap a row for its dashboard editor.
 *
 * The page says one thing about LoR at most ([Gates.lor]): never read and not reachable, one card
 * with the one thing to do and nothing else; read before and not reachable now, one banner over
 * what it read. No section says why it is empty of LoR. Drawn from [PanelUi]; the app's
 * `LorPanel()` builds it (lor-rgx4).
 */

/** How many people a group lists on the cover screen before "Open People in LoR". */
private const val PEOPLE_NARROW = 3

/** My Day. */
@Composable
fun LorPanel(
    ui: PanelUi,
    on: PanelActions,
    grid: InGrid = InGrid(),
    page: DayPage = DayPage.TODAY,
    navigate: ((DayPage) -> Unit)? = null,
    day: DayArrangement = DayArrangement(),
    arrange: (() -> Unit)? = null,
    /** What Goals opens on first, "goal:<id>" or "habit:<id>": the lab's fixtures. */
    chosen: String? = null,
    /** When opening [DayPage.ASSISTANT] from a message notification, focus Inbox first. */
    assistantInbox: Boolean = false,
) {
    if (page == DayPage.ASSISTANT) {
        AssistantPanel(ui, on, grid, initialInbox = assistantInbox)
        return
    }
    // One scroll for both forms, so a fold keeps its place; the goal or habit open on Goals likewise.
    val scroll = rememberScrollState()
    val detailScroll = rememberScrollState()
    var chosenKey by rememberSaveable { mutableStateOf(chosen) }
    val choice = Chosen(chosenKey) { chosenKey = it }
    // The Agent page's veil, so the text reads on any wallpaper.
    BoxWithConstraints(Modifier.fillMaxSize().background(Veil).then(grid.insets)) {
        val lor = ui.lor
        val gate = Gates.lor(lor)
        if (gate is PageGate.Blocked) {
            Gate(Gates.lorCopy(gate.state), busy = lor.retrying, on)
            return@BoxWithConstraints
        }
        val home = lor.home
        if (gate == PageGate.Loading || home == null) {
            GateWait("Reading LoR…")
            return@BoxWithConstraints
        }
        val wide = maxWidth >= 600.dp
        val head: @Composable () -> Unit = {
            if (gate is PageGate.Stale) StaleBanner(Gates.banner(gate.since, lor.now), lor.retrying, on.retry)
            Notice(ui.notice)
        }
        if (page == DayPage.GOALS) {
            val focus = home.focus
            if (wide && focus != null) {
                // The inner screen: the list, and beside it what is chosen in it, each scrolling on its own (lor-iwab).
                Row(Modifier.fillMaxSize()) {
                    ScrollColumn(scroll, Modifier.weight(1f), bottom = 120.dp, grid) {
                        head()
                        GoalsList(lor, on, home, focus, day, choice, beside = true, navigate)
                    }
                    ScrollColumn(detailScroll, Modifier.weight(1f), bottom = 120.dp, grid) {
                        Box(Modifier.labAnchor("goal-detail")) { Column { ChosenDetail(lor, on, focus, choice, day) } }
                    }
                }
                return@BoxWithConstraints
            }
            ScrollColumn(scroll, Modifier.fillMaxWidth(), bottom = 120.dp, grid) {
                head()
                if (focus == null) Link("Goals and habits") { on.openLor("/goals", Tap.CARD) }
                else GoalsList(lor, on, home, focus, day, choice, beside = false, navigate)
            }
            return@BoxWithConstraints
        }
        ScrollColumn(scroll, Modifier.fillMaxWidth(), bottom = 120.dp, grid) {
            head()
            if (page == DayPage.TIME) {
                SectionCard("Timer") { Timer(lor, on) }
                RecentCard(lor, on, home, full = true)
                if (home.focus == null) Link("Review time") { on.openLor("/?view=time", Tap.CARD) }
                return@ScrollColumn
            }
            TodayCard(lor, on, home, wide)
            AssistantSummaryCard(lor, on, navigate)
            // The sections in the owner's order, those hidden left out (lor-iwab). On the inner
            // screen Next runs the width; the sections between pair off into two columns in turn,
            // and one alone runs the width too.
            val shown = day.myDay.shown.filter { present(it, lor, home) }
            val section: @Composable (DaySection) -> Unit = { s -> Section(s, lor, on, home, wide, navigate, day) }
            if (!wide) shown.forEach { key(it.id) { section(it) } }
            else {
                var run = mutableListOf<DaySection>()
                val rows = mutableListOf<List<DaySection>>()
                for (s in shown) {
                    if (s == DaySection.NEXT) {
                        if (run.isNotEmpty()) rows += run
                        rows += listOf(s)
                        run = mutableListOf()
                    } else run += s
                }
                if (run.isNotEmpty()) rows += run
                for (r in rows) {
                    // Next, and a section alone between two Nexts or at an end, run the width.
                    r.singleOrNull()?.let { section(it); continue }
                    Row(Modifier.fillMaxWidth()) {
                        Column(Modifier.weight(1f)) { r.filterIndexed { i, _ -> i % 2 == 0 }.forEach { key(it.id) { section(it) } } }
                        Column(Modifier.weight(1f)) { r.filterIndexed { i, _ -> i % 2 == 1 }.forEach { key(it.id) { section(it) } } }
                    }
                }
            }
            if (arrange != null) Link("Arrange My Day") { arrange() }
        }
    }
}

/** Whether [s] has anything to draw now: Needs you with no flag, People with nobody due, and Tasks before their read draw nothing, so they take no column. */
private fun present(s: DaySection, lor: LorUi, home: LorHome): Boolean = when (s) {
    DaySection.NEEDS_YOU -> home.needsYou.isNotEmpty()
    DaySection.TASKS -> lor.tasks.value != null
    DaySection.PEOPLE -> lor.people.value?.let { it.overdue.isNotEmpty() || it.birthdays.isNotEmpty() } == true
    DaySection.RECENT -> home.focus != null
    DaySection.HABITS -> home.focus != null
    DaySection.GOALS, DaySection.NEXT -> true
}

/** One of My Day's sections on Today. */
@Composable
private fun Section(s: DaySection, lor: LorUi, on: PanelActions, home: LorHome, wide: Boolean, navigate: ((DayPage) -> Unit)?, day: DayArrangement) {
    when (s) {
        DaySection.NEXT -> {
            // The next free stretch's one thing, or the running project kept close (lor-4s3y).
            NextCard(lor, on, home)
            ContextCard(lor, on, home, wide)
        }
        DaySection.GOALS -> home.focus?.let { GoalCard(lor, on, it, full = false, navigate, day) } ?: Link("Goals and habits") { on.openLor("/goals", Tap.CARD) }
        DaySection.HABITS -> home.focus?.let { HabitCard(lor, on, it, full = false, day) }
        DaySection.RECENT -> RecentCard(lor, on, home, full = false, navigate = navigate)
        DaySection.NEEDS_YOU -> Flags(lor, on, home)
        DaySection.TASKS -> lor.tasks.value?.let { DueSoonCard(lor, on, it) }
        DaySection.PEOPLE -> lor.people.value?.let { PeopleCard(lor, on, it, max = PEOPLE_NARROW) }
    }
}

/** The app's Goals page: the timer while one runs, every goal and habit, then the open tasks. */
@Composable
private fun GoalsList(lor: LorUi, on: PanelActions, home: LorHome, focus: DayFocus, day: DayArrangement, chosen: Chosen, beside: Boolean, navigate: ((DayPage) -> Unit)?) {
    if (home.day.running != null) SectionCard("Now") { Timer(lor, on) }
    GoalCard(lor, on, focus, full = true, navigate, day, chosen, beside)
    HabitCard(lor, on, focus, full = true, day, chosen, beside)
    lor.tasks.value?.let { TasksCard(lor, on, it) }
}

/** LoR's flags: the flagged tasks, oldest flag first, as the web's Today lists them. Nothing when nothing is flagged. */
@Composable
private fun Flags(lor: LorUi, on: PanelActions, home: LorHome) {
    if (home.needsYou.isEmpty()) return
    SectionHeader("Needs you", home.needsYou.size.toString())
    home.needsYou.forEach { key(it.id) { LorFlagCard(lor, on, it) } }
}

/**
 * LoR's work queue for the agent (`agent_queue`) as rows: tasks queued for the next run, oldest
 * first, then those a run is working in a T3 thread. A row's text opens its thread in T3, or the
 * task in the dashboard when no run has it; a long press takes it back. At most [max], then
 * "N more" ([more]).
 */
@Composable
internal fun AgentQueueRows(ui: PanelUi, on: PanelActions, queue: List<LorHome.AgentTask>, max: Int? = null, more: (() -> Unit)? = null) {
    val lor = ui.lor
    val (shown, hidden) = LorRows.cap(queue, max)
    shown.forEach { t ->
        key(t.id) {
            val thread = t.thread
            var menu by remember { mutableStateOf(false) }
            Box {
                LorRow(
                    t.title, LorRows.agentLine(t), mark = Cy, label = if (thread != null) "Open in T3" else "Open in LoR",
                    failure = lor.failures[t.id], busy = t.id in lor.busy,
                    onLongClick = { menu = true },
                ) {
                    if (thread != null) on.openThread(thread, Tap.CARD) else on.openLor(LorRows.taskPath(t.id), Tap.CARD)
                }
                RowMenu(menu, { menu = false }, "Take back") {
                    // Queueing again a task a run has claimed would start a second run on it, so only a task still waiting in the queue gets an Undo.
                    on.task(t.id, t.title, TaskWrite.UNQUEUE, "Taken back: ${t.title}", TaskWrite.QUEUE.takeIf { t.queuedAt != null && thread == null }, thread)
                }
            }
        }
    }
    if (hidden > 0) More(hidden, more)
}

/**
 * Home's `t3-queue` block: the agent's queue, five then "N more". It stands alone in a stack, so
 * with nothing read it says where LoR stands in one line.
 */
@Composable
fun AgentTasks(ui: PanelUi, on: PanelActions, max: Int? = null, more: (() -> Unit)? = null) {
    val lor = ui.lor
    val home = lor.home
    val down = lor.state?.takeIf { it != ServiceState.Ready }
    SectionHeader("With the agent", home?.agentQueue?.size?.takeIf { down == null || it > 0 }?.toString())
    if (home == null) {
        if (down == null) Unseen("Reading LoR…") else Unreachable(Gates.lorLine(down), lor.retrying, on.retry)
        return
    }
    AgentQueueRows(ui, on, home.agentQueue, max, more)
    if (home.agentQueue.isEmpty()) Unseen("Nothing is given to the agent.")
}

/** The cover screen's Tasks card, as the web's Due soon: the first six open tasks, then "All N tasks", which opens the dashboard's Tasks. */
@Composable
private fun DueSoonCard(lor: LorUi, on: PanelActions, t: LorTasks) {
    SectionCard("Tasks", "${t.open} open") {
        val rows = LorRows.dueSoon(t.copy(tasks = myDayTasks(lor, t)))
        if (rows.isEmpty()) Unseen(tasksEmptyCopy(lor, t))
        rows.forEach { (task, done) -> key(task.id) { TaskRow(lor, on, task, { LorRows.dueSoonLine(task, it) }, done) } }
        Link("All ${t.open} tasks") { on.openLor("/tasks", Tap.CARD) }
    }
}

/** The tasks My Day's Tasks card lists: excluding flagged tasks (shown in Needs you) and agent-assigned tasks (shown on Agent). */
internal fun myDayTasks(lor: LorUi, t: LorTasks): List<LorTasks.Task> {
    val flagged = lor.home?.needsYou.orEmpty().mapTo(HashSet()) { it.id }
    val withAgent = lor.home?.agentQueue.orEmpty().mapTo(HashSet()) { it.id }
    return t.tasks.filter { it.id !in flagged && !it.agent && it.id !in withAgent }
}

/** Empty-card copy for Tasks: distinguishes zero open tasks from open tasks already shown in Needs you or With the agent. */
internal fun tasksEmptyCopy(lor: LorUi, t: LorTasks): String {
    if (t.open == 0) return "No open tasks."
    if (t.open > t.tasks.size) return "None of the first ${t.tasks.size} open tasks are listed here."
    val flagged = lor.home?.needsYou.orEmpty().mapTo(HashSet()) { it.id }
    val withAgent = lor.home?.agentQueue.orEmpty().mapTo(HashSet()) { it.id }
    val hasFlagged = t.tasks.any { it.id in flagged }
    val hasAgent = t.tasks.any { it.agent || it.id in withAgent }
    return when {
        hasFlagged && hasAgent -> "All open tasks are in Needs you or with the agent."
        hasFlagged -> "All open tasks are in Needs you above."
        hasAgent -> "All open tasks are with the agent."
        else -> "No other open tasks."
    }
}

/** The inner screen's Tasks card: every open task grouped by due date, as the web's Tasks groups them, then those done today. */
@Composable
private fun TasksCard(lor: LorUi, on: PanelActions, t: LorTasks) {
    SectionCard("Tasks", "${t.open} open") {
        val groups = LorRows.groups(myDayTasks(lor, t), t.today)
        if (groups.isEmpty()) Unseen(tasksEmptyCopy(lor, t))
        groups.forEach { g ->
            GroupHead(g.title, g.tasks.size)
            g.tasks.forEach { key(it.id) { TaskRow(lor, on, it, { _ -> LorRows.taskLine(it, t.today) }) } }
        }
        // Done today under the open ones, struck through: a task ticked here stays in sight.
        if (t.doneToday.isNotEmpty()) {
            GroupHead("Done today", t.doneToday.size)
            t.doneToday.forEach { key(it.id) { TaskRow(lor, on, it, { _ -> LorRows.taskLine(it, t.today) }, wasDone = true) } }
        }
        if (t.open > t.tasks.size) Unseen("The first ${t.tasks.size} of ${t.open} open tasks.")
        Link("Open Tasks in LoR") { on.openLor("/tasks", Tap.CARD) }
    }
}

/**
 * People: who is past their keep-in-touch cadence, most overdue first, and birthdays within 30
 * days; at most [max] of each on the cover screen. Nothing when there is nobody in either.
 */
@Composable
private fun PeopleCard(lor: LorUi, on: PanelActions, p: LorPeople, max: Int?) {
    if (p.overdue.isEmpty() && p.birthdays.isEmpty()) return
    SectionCard("People", (p.overdue.size + p.birthdays.size).toString()) {
        if (p.overdue.isNotEmpty()) {
            GroupHead("Time to catch up", p.overdue.size)
            LorRows.cap(p.overdue, max).first.forEach {
                key("o" + it.id) { PersonRow(on, it.name, it.kind, listOfNotNull(LorRows.lastTouch(it, lor.now), LorRows.overdueLine(it)).joinToString(" · "), it.id) }
            }
        }
        if (p.birthdays.isNotEmpty()) {
            GroupHead("Birthdays", p.birthdays.size)
            LorRows.cap(p.birthdays, max).first.forEach { key("b" + it.id) { PersonRow(on, it.name, it.kind, LorRows.birthdayLine(it), it.id) } }
        }
        Link("Open People in LoR") { on.openLor("/people", Tap.CARD) }
    }
}

/**
 * A task in a Tasks card. Its tick marks it done or not ([TaskWrite.DONE],
 * [TaskWrite.REOPEN], as the web's `TaskCheck`), with Undo; a Google task has none, being done in
 * Google Tasks. A long press on an owner's open task offers Give to the agent, with Undo; one with
 * the agent is tagged so. [wasDone] is whether the reply has it done; a write since may have changed it.
 * [line] is the line under it, given whether it is done now.
 */
@Composable
private fun TaskRow(lor: LorUi, on: PanelActions, t: LorTasks.Task, line: (Boolean) -> String, wasDone: Boolean = false) {
    val done = lor.done(t.id, wasDone)
    val busy = t.id in lor.busy
    val home = lor.home
    val withAgent = home?.agentQueue?.any { it.id == t.id } == true
    // Older servers send the creator in agent. Keep the full-queue guard until lor-4h34.
    val owners = home != null && !withAgent && home.agentQueue.size < AGENT_QUEUE_CAP
    var menu by remember { mutableStateOf(false) }
    Box {
        LorRow(
            t.title, line(done).ifEmpty { null }, mark = if (t.flagged) Or else null, label = "Open in LoR", done = done,
            tag = "with the agent".takeIf { withAgent && !done },
            failure = lor.failures[t.id], busy = busy,
            lead = {
                if (t.google) Spacer(Modifier.size(48.dp))
                else Tick(done, t.title, enabled = !busy, anchor = "tick:${t.id}") {
                    if (done) on.task(t.id, t.title, TaskWrite.REOPEN, "Reopened: ${t.title}", TaskWrite.DONE, null)
                    else on.task(t.id, t.title, TaskWrite.DONE, "Done: ${t.title}", TaskWrite.REOPEN, null)
                }
            },
            trailing = { if (!done && !withAgent) StartHere(lor, on, t.id) },
            onLongClick = if (owners && !done) ({ menu = true }) else null,
        ) { on.openLor(LorRows.taskPath(t.id), Tap.CARD) }
        RowMenu(menu, { menu = false }, "Give to the agent") {
            on.task(t.id, t.title, TaskWrite.QUEUE, "Given to the agent: ${t.title}", TaskWrite.UNQUEUE, null)
        }
    }
}

/** How many tasks `/device/home`'s `agent_queue` carries at most (`AGENT_QUEUE` in `src/server/device.ts`): a full one may have left some out. */
private const val AGENT_QUEUE_CAP = 10

/** The tick's box; its touch target is 48 dp. */
private val TICK = 18.dp

/** A task's tick, DESIGN.md's checkbox: a small rounded box in the edge colour, amber with a check when done. */
@Composable
private fun Tick(done: Boolean, title: String, enabled: Boolean, anchor: String, onToggle: () -> Unit) {
    Box(
        Modifier
            .size(48.dp)
            .labAnchor(anchor)
            .toggleable(done, enabled = enabled, role = Role.Checkbox) { onToggle() }
            .semantics { contentDescription = title },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(Modifier.size(TICK).alpha(if (enabled) 1f else 0.45f)) {
            val stroke = 1.5.dp.toPx()
            drawRoundRect(if (done) Or else Edge, cornerRadius = CornerRadius(4.dp.toPx()), style = Stroke(stroke))
            if (done) {
                val w = size.width
                val path = Path().apply { moveTo(0.22f * w, 0.52f * w); lineTo(0.42f * w, 0.72f * w); lineTo(0.78f * w, 0.3f * w) }
                drawPath(path, Or, style = Stroke(2.dp.toPx()))
            }
        }
    }
}

/** A row's long-press menu of one write. */
@Composable
private fun RowMenu(open: Boolean, close: () -> Unit, text: String, onClick: () -> Unit) {
    DropdownMenu(open, close, containerColor = Raised, shape = Round.medium) {
        MenuItem(text) {
            close()
            onClick()
        }
    }
}

@Composable
private fun PersonRow(on: PanelActions, name: String, kind: String, line: String?, id: String) {
    LorRow(if (kind == "person") name else "$name · $kind", line, label = "Open in LoR") { on.openLor(LorRows.personPath(id), Tap.CARD) }
}

/**
 * A row of a list: its title and the line under it, both opening its place, and a long press
 * ([onLongClick]) its menu. [lead] is drawn first (a task's tick); [mark] is a small dot before the
 * text (amber for a flag, cyan for the agent); a [done] task's title is dim and struck through, as
 * the web's. [tag] leads the line in cyan ("with the agent"); [failure] is why the row's last write
 * failed, under it; while [busy] a write is under way and the row is dimmed.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun LorRow(
    title: String,
    line: String?,
    mark: Color? = null,
    label: String,
    done: Boolean = false,
    tag: String? = null,
    failure: String? = null,
    busy: Boolean = false,
    lead: (@Composable () -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
    onLongClick: (() -> Unit)? = null,
    onClick: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .combinedClickable(onClickLabel = label, onLongClickLabel = onLongClick?.let { "Menu" }, onLongClick = onLongClick, onClick = onClick)
            .padding(start = if (lead != null) 3.dp else 18.dp, end = 18.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        lead?.invoke()
        Box(Modifier.size(6.dp).background(mark ?: Color.Transparent, CircleShape))
        Column(Modifier.weight(1f).padding(start = 10.dp).alpha(if (busy) 0.6f else 1f)) {
            Text(
                title,
                style = BodyText.copy(color = if (done) Dim else Txt, textDecoration = if (done) TextDecoration.LineThrough else null),
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            val text = buildAnnotatedString {
                if (tag != null) withStyle(SpanStyle(color = Cy)) { append(tag) }
                if (tag != null && line != null) append(" · ")
                if (line != null) append(line)
            }
            if (text.isNotEmpty()) Text(text, style = SmallText, maxLines = 2, overflow = TextOverflow.Ellipsis)
            failure?.let { Text(it, style = SmallText.copy(color = Bad), maxLines = 3, overflow = TextOverflow.Ellipsis) }
        }
        trailing?.invoke()
    }
}

/** A group's head inside a list: DESIGN.md's label, with its count. */
@Composable
private fun GroupHead(title: String, count: Int) {
    Row(Modifier.fillMaxWidth().padding(start = 18.dp, end = 18.dp, top = 14.dp, bottom = 4.dp)) {
        Text(title.uppercase(), style = Type.label, modifier = Modifier.weight(1f))
        Text(count.toString(), style = Type.label)
    }
}

/** A line that opens the dashboard, under a list. */
@Composable
internal fun Link(text: String, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable(role = Role.Button, onClick = onClick).padding(horizontal = 18.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text, style = Type.button.copy(color = Or))
    }
}
