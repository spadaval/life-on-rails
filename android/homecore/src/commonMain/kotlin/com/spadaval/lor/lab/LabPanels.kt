package com.spadaval.lor.lab

import com.spadaval.lor.lor.HabitDays

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Canvas
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.unit.dp
import com.spadaval.lor.agent.AgentPage
import com.spadaval.lor.agent.Kept
import com.spadaval.lor.agent.Loaded
import com.spadaval.lor.agent.LorUi
import com.spadaval.lor.agent.PanelActions
import com.spadaval.lor.agent.PanelUi
import com.spadaval.lor.agent.RepliesUi
import com.spadaval.lor.agent.ServiceState
import com.spadaval.lor.agent.T3Link
import com.spadaval.lor.agent.T3Ui
import com.spadaval.lor.agent.TaskWrite
import com.spadaval.lor.agent.ThreadRead
import com.spadaval.lor.home.LorReach
import com.spadaval.lor.home.SetupActions
import com.spadaval.lor.home.SetupCard
import com.spadaval.lor.home.SetupUi
import com.spadaval.lor.lor.LorBlock
import com.spadaval.lor.lor.LorBlockKind
import com.spadaval.lor.lor.LorHome
import com.spadaval.lor.lor.LorAssistant
import com.spadaval.lor.lor.LorPanel
import com.spadaval.lor.lor.LorReplies
import com.spadaval.lor.quicksend.CaptureMode
import com.spadaval.lor.quicksend.QuickSendSheet
import com.spadaval.lor.quicksend.SheetActions
import com.spadaval.lor.quicksend.SheetUi
import com.spadaval.lor.quicksend.Shot
import com.spadaval.lor.t3.PendingRequest
import com.spadaval.lor.t3.T3Thread
import com.spadaval.lor.t3.ThreadMessage
import com.spadaval.lor.ui.Edge
import com.spadaval.lor.ui.LorTheme
import com.spadaval.lor.ui.Or
import com.spadaval.lor.ui.PanelFace
import com.spadaval.lor.ui.TimerChoices
import com.spadaval.lor.ui.TimerChoicesRead
import com.spadaval.lor.ui.TimerRun
import com.spadaval.lor.ui.TimerUi
import com.spadaval.lor.ui.Timers
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.time.Instant
import com.spadaval.lor.t3.Question as T3Question
import com.spadaval.lor.t3.ThreadState as T3State

/*
 * The Agent page, My Day, LoR's blocks, the set-up card and the Quick Capture sheet in the lab
 * (lor-rgx4), drawn by the same functions the app calls, from the fixture's parts ([LabPanels]).
 * Until home's grid draws in the module (lor-xdoi), `current` draws one of them alone when the state
 * points at it:
 *
 * - `where.cell` at a `t3` panel of the layout: the agent page; with `where.open` THREAD, the thread
 *   `where.target` chosen (the inner screen shows it beside the page).
 * - `where.cell` at a `lor` panel: My Day.
 * - `where.cell` at a stack with LoR's blocks: those blocks, one under another.
 * - `where.open` QUICK_SEND: the Quick Capture sheet over the wallpaper, on Ask Agent; `where.target`
 *   "task" or "note" opens it on that kind, and "assist" as the assistant does, with a screenshot.
 * - No layout file and set-up not done (a first run): the set-up card at the foot of the screen.
 *
 * Taps change the drawn state as the app's calls would once they succeed: an approval or answer
 * clears its card, the timer starts and stops, a tick marks a task done. Nothing is sent anywhere.
 */

/** Draws the panel the scene's state points at, and says whether it drew one. */
@Composable
fun PanelScreen(scene: LabScene): Boolean {
    val f = scene.fixture
    val target = LabPanels.target(f) ?: return false
    var ui by remember(f) { mutableStateOf(LabPanels.ui(f)) }
    val on = remember(f) { LabPanels.actions(f, { ui }, { ui = it }) }
    LorTheme {
        when (target) {
            Target.AGENT -> AgentPage(ui, on)
            Target.LOR -> LorPanel(ui, on)
            is Target.Blocks -> Column(Modifier.fillMaxSize().padding(top = 24.dp)) {
                target.kinds.forEach { LorBlock(it, ui, on, more = {}) }
            }
            Target.SHEET -> LabQuickCapture(LabPanels.sheet(f), LabPanels.sheetActions)
            Target.SETUP -> Box(Modifier.fillMaxSize()) {
                SetupCard(LabPanels.setup(f), SetupActions(), Modifier.align(Alignment.BottomCenter).padding(start = 12.dp, end = 12.dp, bottom = 16.dp))
            }
        }
    }
    return true
}

/** What a state points the lab at. */
sealed interface Target {
    data object AGENT : Target
    data object LOR : Target
    data class Blocks(val kinds: List<LorBlockKind>) : Target
    data object SHEET : Target
    data object SETUP : Target
}

/** A fixture's parts as the panels' state, and the lab's answers to their taps. */
object LabPanels {
    private val blockTypes = mapOf(
        "today" to LorBlockKind.TODAY,
        "needs-you" to LorBlockKind.NEEDS_YOU,
        "running" to LorBlockKind.RUNNING,
        "t3-queue" to LorBlockKind.T3_QUEUE,
        "timer" to LorBlockKind.TIMER,
    )

    /** Which panel [f] points at, or null for none of these. */
    fun target(f: Fixture): Target? {
        if (f.where.open == Opened.QUICK_SEND) return Target.SHEET
        val cell = f.where.cell
        if (cell == null) return if (f.layout == null && !f.settings.setupDone) Target.SETUP else null
        val panel = panelAt(f.layout ?: return null, cell) ?: return null
        return when (panel["type"]?.jsonPrimitive?.content) {
            "t3" -> Target.AGENT
            "lor" -> Target.LOR
            "stack" -> panel["blocks"]?.jsonArray.orEmpty()
                .mapNotNull { blockTypes[it.jsonObject["type"]?.jsonPrimitive?.content] }
                .takeIf { it.isNotEmpty() }?.let { Target.Blocks(it) }
            else -> null
        }
    }

    /** The active layout's panel at [cell], `[column, row]`. */
    private fun panelAt(layout: JsonObject, cell: List<Int>): JsonObject? {
        val active = layout["active"]?.jsonPrimitive?.content
        val layouts = layout["layouts"]?.jsonArray.orEmpty().map { it.jsonObject }
        val chosen = layouts.firstOrNull { it["name"]?.jsonPrimitive?.content == active } ?: layouts.firstOrNull() ?: return null
        return chosen["panels"]?.jsonArray.orEmpty().map { it.jsonObject }.firstOrNull { p ->
            p["at"]?.jsonArray?.map { it.jsonPrimitive.content.toInt() } == cell
        }
    }

    fun ui(f: Fixture): PanelUi {
        val home = f.lor.home
        val now = Instant.parse(f.clock.now)
        return PanelUi(
            lor = LorUi(
                home = home.reply?.let(LorReplies::home),
                state = state(home),
                current = home.load == Load.OK,
                tasks = kept(f.lor.tasks, LorReplies::tasks),
                assistant = kept(f.lor.assistant, LorAssistant::parse),
                people = kept(f.lor.people, LorReplies::people),
                now = now,
                zone = f.clock.zone,
                ticks = false,
            ),
            t3 = t3(f.t3),
            chosen = f.where.target.takeIf { f.where.open == Opened.THREAD },
        )
    }

    /** A read's state as the app's reader would hold it: ready, not known while the first read runs, else what the fixture says is wrong. */
    fun state(read: Read): ServiceState? = when (read.load) {
        Load.OK -> ServiceState.Ready
        Load.LOADING -> null
        Load.STALE, Load.FAILED -> read.down
    }

    private fun <T> kept(read: Read, parse: (JsonObject) -> T) = Kept(
        value = read.reply?.let(parse),
        state = state(read),
        current = read.load == Load.OK,
        at = read.readAt?.let(Instant::parse),
    )

    internal fun link(status: T3Status) = when (status) {
        T3Status.NOT_PAIRED -> T3Link.NOT_PAIRED
        T3Status.STOPPED, T3Status.CONNECTING -> T3Link.CONNECTING
        T3Status.LIVE -> T3Link.LIVE
        T3Status.RETRYING -> T3Link.RETRYING
        T3Status.REJECTED -> T3Link.REJECTED
    }

    fun t3(t: T3) = T3Ui(
        link = link(t.status),
        error = t.error.takeIf { t.status == T3Status.REJECTED },
        seenAt = t.seenAt?.let(Instant::parse),
        // The shell's snapshot has arrived when live, or when what was seen before stays listed.
        loaded = t.status == T3Status.LIVE || t.threads.isNotEmpty(),
        threads = t.threads.map { th ->
            T3Thread(
                id = th.id,
                title = th.title,
                projectId = th.project,
                projectTitle = th.project,
                state = T3State.valueOf(th.state.name),
                updatedAt = th.updatedAt,
                lastError = th.lastError,
                requests = th.requests.map { PendingRequest(th.id, it.id, it.kind) },
                runStartedAt = th.runStartedAt,
            )
        },
    )

    /** The questions a fixture's request asks, as T3 sends them. */
    private fun questions(t: T3, requestId: String): List<T3Question> = t.questions[requestId].orEmpty().map { q ->
        T3Question(q.id, q.header, q.question, q.options.map { T3Question.Option(it.label, it.description) }, q.multiSelect, q.allowCustomAnswer)
    }

    private fun messages(t: T3, threadId: String): List<ThreadMessage> = t.messages[threadId].orEmpty().mapIndexed { i, m ->
        ThreadMessage("$threadId-$i", m.fromUser, m.text, m.at, m.streaming)
    }

    /** The picker's intents: the fixture's timer part, as `/device/state` lists them. */
    fun choices(t: Timer) = TimerChoices(
        recent = t.recent.map { com.spadaval.lor.ui.TimerIntent(it.id, it.title, it.type) },
        all = t.intents.map { com.spadaval.lor.ui.TimerIntent(it.id, it.title, it.type) },
    )

    /** The tile's sheet reads `/device/state`, which is the fixture's timer part. */
    fun timerUi(f: Fixture): TimerUi {
        val t = f.timer
        val now = Instant.parse(f.clock.now).toEpochMilliseconds()
        val start = t.start?.let { Instant.parse(it).toEpochMilliseconds() } ?: now
        val name = t.intent ?: t.title ?: Timers.UNLABELLED
        return TimerUi(
            run = when (t.state) {
                TimerState.RUNNING -> TimerRun(name, start)
                TimerState.PAUSED -> TimerRun(name, start, t.pausedAt?.let { Instant.parse(it).toEpochMilliseconds() } ?: now)
                TimerState.IDLE, TimerState.UNREACHABLE -> null
            },
            read = t.state != TimerState.UNREACHABLE,
            down = t.error.takeIf { t.state == TimerState.UNREACHABLE },
            nowMs = now,
            zone = f.clock.zone,
            ticks = false,
        )
    }

    /** The sheet's answers in the lab: every send works at once. */
    val sheetActions = SheetActions(send = { _, _, _, _, done -> done(null) }, save = { _, _, done -> done(null) })

    /**
     * The taps' answers: each changes the drawn state as the app's call would on success.
     * [capture] and [settings] leave the page, so whoever draws it says where they go.
     */
    /** The demo day's suggestion, which a stop in the lab brings back. */
    private val demoSuggestion by lazy { com.spadaval.lor.lor.LorReplies.home(Parts.obj(DemoDay.home)).focus?.suggestion }

    fun actions(f: Fixture, get: () -> PanelUi, set: (PanelUi) -> Unit, capture: (CaptureMode) -> Unit = {}, settings: () -> Unit = {}, inbox: () -> Unit = {}): PanelActions {
        fun lor(change: (LorUi) -> LorUi) = set(get().let { it.copy(lor = change(it.lor)) })
        fun home(change: (LorHome) -> LorHome) = lor { l -> l.copy(home = l.home?.let(change)) }
        return PanelActions(
            habit = { id ->
                home { h ->
                    val focus = h.focus
                    h.copy(focus = focus?.copy(habits = focus.habits.map {
                        if (it.id == id) HabitDays.log(it, it.history?.days?.lastOrNull()?.date ?: "", remove = false) else it
                    }))
                }
            },
            habitDay = { id, date, remove ->
                home { h ->
                    val focus = h.focus
                    h.copy(focus = focus?.copy(habits = focus.habits.map { if (it.id == id) HabitDays.log(it, date, remove) else it }))
                }
            },
            timer = { action, intentId, title, done ->
                home { h ->
                    val running = h.day.running
                    val next = when (action) {
                        "start" -> LorHome.Running(f.timer.intents.firstOrNull { it.id == intentId }?.title ?: h.focus?.goals?.find { it.id == intentId }?.title ?: get().lor.tasks.value?.tasks?.find { it.id == intentId }?.title ?: title ?: Timers.UNLABELLED, h.now, paused = false, intentId = intentId, note = title)
                        "pause" -> running?.copy(paused = true, pausedAt = h.now)
                        "resume" -> running?.copy(paused = false, pausedAt = null)
                        else -> null
                    }
                    // As the server answers: a running project or task brings its context and drops the suggestion; a stop brings the suggestion back.
                    val suggestion = demoSuggestion
                    val context = Parts.runningContext.takeIf { next != null && it.intentId == next.intentId }
                    h.copy(day = h.day.copy(running = next), focus = h.focus?.copy(suggestion = if (next == null) suggestion else null, context = context))
                }
                done(null)
            },
            timerChoices = { TimerChoicesRead(choices(f.timer)) },
            task = { id, _, action, _, _, _ ->
                when (action) {
                    TaskWrite.DONE -> {
                        lor { it.copy(done = it.done + (id to true)) }
                        home { h -> h.copy(needsYou = h.needsYou.filterNot { n -> n.id == id }) }
                    }
                    TaskWrite.REOPEN -> lor { it.copy(done = it.done + (id to false)) }
                    TaskWrite.SEEN -> home { h -> h.copy(needsYou = h.needsYou.filterNot { n -> n.id == id }) }
                    TaskWrite.UNQUEUE -> home { h -> h.copy(agentQueue = h.agentQueue.filterNot { t -> t.id == id }) }
                    TaskWrite.QUEUE -> {}
                }
            },
            openThread = { id, _ -> set(get().copy(notice = "Lab · Open T3 thread $id")) },
            deny = { card -> card.request?.let { r -> set(get().let { it.copy(t3 = it.t3.copy(answered = it.t3.answered + r.requestId)) }) } },
            answer = { card, _ -> card.request?.let { r -> set(get().let { it.copy(t3 = it.t3.copy(answered = it.t3.answered + r.requestId)) }) } },
            questions = { request, live -> if (live) Loaded(questions(f.t3, request.requestId)) else null },
            choose = { id -> set(get().copy(chosen = id)) },
            readThread = { thread, live -> if (live || f.t3.messages.containsKey(thread.id)) ThreadRead(thread.id, messages(f.t3, thread.id), null) else null },
            editReply = { id, text -> set(get().let { it.copy(replies = it.replies.copy(drafts = it.replies.drafts + (id to text))) }) },
            sendReply = { id -> set(get().let { it.copy(replies = RepliesUi(it.replies.drafts - id)) }) },
            capture = capture,
            openSettings = settings,
            openAssistant = inbox,
        )
    }

    /** The set-up card on a first run: the home role from the phone's permissions, T3's pairing, and LoR's read of `/device/home`. */
    fun setup(f: Fixture): SetupUi {
        val home = f.lor.home
        return SetupUi(
            home = f.phone.permissions["home"] == true,
            paired = link(f.t3.status).let { it != T3Link.NOT_PAIRED && it != T3Link.REJECTED },
            lor = when (home.load) {
                Load.OK -> LorReach.Reached
                Load.LOADING -> LorReach.Checking
                Load.STALE, Load.FAILED -> LorReach.Failed(home.error ?: "")
            },
            where = f.settings.serverUrl.substringAfter("://").substringBefore('/').ifEmpty { f.settings.serverUrl },
        )
    }

    /**
     * The sheet as the state opens it: T3's projects as the fixture lists them (the app's
     * `shell.projects`), each thread under the project its title names, the kind `where.target`
     * names ("task", "note", else Ask Agent), and the assistant's screenshot when it is "assist".
     */
    fun sheet(f: Fixture, mode: CaptureMode? = null): SheetUi {
        val t3 = f.t3
        val byTitle = t3.projects.entries.associate { (id, title) -> title to id }
        return SheetUi(
            link = link(t3.status),
            loaded = t3.status == T3Status.LIVE || t3.threads.isNotEmpty() || t3.projects.isNotEmpty(),
            projects = t3.projects,
            threads = t3.threads.mapNotNull { th -> byTitle[th.project]?.let { th.id to it } }.toMap(),
            shot = if (f.where.target == "assist") Shot(screenshot(), done = true, appLabel = "Chrome") else null,
            initial = f.where.typed,
            mode = mode ?: CaptureMode.entries.firstOrNull { it.name.equals(f.where.target, ignoreCase = true) } ?: CaptureMode.ASK,
        )
    }

    /** A stand-in screenshot: a phone screen in the app's colours, 90 by 200. */
    private fun screenshot(): ImageBitmap {
        val image = ImageBitmap(90, 200)
        val canvas = Canvas(image)
        canvas.drawRect(0f, 0f, 90f, 200f, Paint().apply { color = PanelFace })
        canvas.drawRect(0f, 0f, 90f, 18f, Paint().apply { color = Edge })
        for (i in 0 until 6) canvas.drawRect(8f, 30f + i * 26f, 82f, 44f + i * 26f, Paint().apply { color = if (i == 2) Or else Edge })
        return image
    }
}

/** An explicit in-memory lab adapter. The phone always supplies its durable Note coordinator. */
@Composable
fun LabQuickCapture(ui: SheetUi, on: SheetActions) {
    var note by remember(ui.opened) { mutableStateOf(com.spadaval.lor.quicksend.NoteUi()) }
    QuickSendSheet(ui.copy(note = note), SheetActions(
        close = on.close, send = on.send, save = on.save,
        note = com.spadaval.lor.quicksend.NoteActions(
            edit = { note = note.copy(draft = it) },
            save = { note = note.copy(draft = "", message = "Note saved (fixture).") },
        ),
    ))
}
