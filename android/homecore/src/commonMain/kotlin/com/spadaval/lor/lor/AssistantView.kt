package com.spadaval.lor.lor

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.spadaval.lor.agent.Gate
import com.spadaval.lor.agent.Gates
import com.spadaval.lor.agent.InGrid
import com.spadaval.lor.agent.LorUi
import com.spadaval.lor.agent.PageGate
import com.spadaval.lor.agent.PanelActions
import com.spadaval.lor.agent.PanelUi
import com.spadaval.lor.agent.ScrollColumn
import com.spadaval.lor.agent.Tap
import com.spadaval.lor.lab.labAnchor
import com.spadaval.lor.ui.Bad
import com.spadaval.lor.ui.BodyText
import com.spadaval.lor.ui.Cy
import com.spadaval.lor.ui.Dim
import com.spadaval.lor.ui.Edge
import com.spadaval.lor.ui.Field
import com.spadaval.lor.ui.GateWait
import com.spadaval.lor.ui.Line
import com.spadaval.lor.ui.LocalClock
import com.spadaval.lor.ui.MenuItem
import com.spadaval.lor.ui.Mute
import com.spadaval.lor.ui.Notice
import com.spadaval.lor.ui.Or
import com.spadaval.lor.ui.Pill
import com.spadaval.lor.ui.Raised
import com.spadaval.lor.ui.Round
import com.spadaval.lor.ui.SectionCard
import com.spadaval.lor.ui.SectionHeader
import com.spadaval.lor.ui.Segmented
import com.spadaval.lor.ui.SmallText
import com.spadaval.lor.ui.StaleBanner
import com.spadaval.lor.ui.StateFill
import com.spadaval.lor.ui.TouchTarget
import com.spadaval.lor.ui.Txt
import com.spadaval.lor.ui.Type
import com.spadaval.lor.ui.Unseen
import com.spadaval.lor.ui.Veil
import com.spadaval.lor.ui.Well
import com.spadaval.lor.ui.panel
import com.spadaval.lor.ui.selection
import kotlin.time.Instant

/*
 * Native Assistant destination (lor-112k): prioritized work queue for T3 follow-through and
 * two-way assistant inbox, plus the My Day summary card. Narrow screens use a Queue / Inbox
 * segmented switcher; wide screens (>= 600 dp) show Queue beside Inbox.
 */

/** Interactive state for the Assistant screen, kept in the process so drafts survive tab switches and folds. */
data class AssistantUi(
    /** Work item ids (plus [SEND_KEY] / [READ_KEY]) with a POST currently in flight. */
    val busy: Set<String> = emptySet(),
    /** Failure text by work item id or [SEND_KEY] / [READ_KEY]. */
    val failures: Map<String, String> = emptyMap(),
    /** Draft text in the inbox composer. */
    val draft: String = "",
    /** Optional message id selected as `reply_to` in the inbox composer. */
    val replyToId: String? = null,
    /** Per-work-item answer drafts for `needs_you` items. */
    val answerDrafts: Map<String, String> = emptyMap(),
    /** A manual refresh of `/device/assistant` is currently running. */
    val refreshing: Boolean = false,
) {
    companion object {
        const val SEND_KEY = "assistant:send"
        const val READ_KEY = "assistant:read"
    }
}

/** Taps and edits from the Assistant screen. */
class AssistantActions(
    val refresh: () -> Unit = {},
    val act: (work: LorAssistant.Work, action: AssistantAction) -> Unit = { _, _ -> },
    val editAnswer: (workId: String, text: String) -> Unit = { _, _ -> },
    val editDraft: (text: String) -> Unit = {},
    val selectReplyTo: (messageId: String?) -> Unit = {},
    val send: () -> Unit = {},
    val markRead: (latestMessageId: String) -> Unit = {},
)

private enum class QueueFilter(val label: String) {
    OPEN("Open"),
    HISTORY("Done"),
    ALL("All"),
}

/** Full Assistant destination: prioritized queue + two-way inbox with manual refresh. */
@Composable
fun AssistantPanel(
    ui: PanelUi,
    on: PanelActions,
    grid: InGrid = InGrid(),
    initialInbox: Boolean = false,
) {
    val lor = ui.lor
    val gate = Gates.assistant(lor)
    BoxWithConstraints(Modifier.fillMaxSize().background(Veil).then(grid.insets).imePadding()) {
        if (gate is PageGate.Blocked) {
            Gate(Gates.assistantCopy(gate.state), busy = lor.retrying || lor.assistantUi.refreshing, on)
            return@BoxWithConstraints
        }
        val assistant = lor.assistant.value
        if (gate == PageGate.Loading || assistant == null) {
            GateWait("Reading Assistant…")
            return@BoxWithConstraints
        }
        val wide = maxWidth >= 600.dp
        val aUi = lor.assistantUi
        var subTab by rememberSaveable(initialInbox) {
            mutableStateOf(if (initialInbox || (assistant.unread > 0 && assistant.needsYouCount == 0 && assistant.proposedCount == 0)) 1 else 0)
        }
        var filter by rememberSaveable { mutableStateOf(QueueFilter.OPEN) }
        val queueScroll = rememberScrollState()
        val inboxScroll = rememberScrollState()

        Column(Modifier.fillMaxSize()) {
            // Top bar with title, status summary, and manual Refresh button.
            AssistantTopBar(assistant, aUi.refreshing || lor.retrying, on.assistant.refresh)
            if (gate is PageGate.Stale) {
                StaleBanner(Gates.banner(gate.since, lor.now), lor.retrying || aUi.refreshing, on.assistant.refresh)
            }
            Notice(ui.notice)

            if (wide) {
                Row(Modifier.weight(1f).fillMaxWidth()) {
                    Box(Modifier.weight(1f).fillMaxHeight()) {
                        ScrollColumn(queueScroll, Modifier.fillMaxWidth(), bottom = 32.dp, grid) {
                            QueuePane(assistant, aUi, lor, on, filter) { filter = it }
                        }
                    }
                    Box(
                        Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .padding(start = 2.dp, end = 10.dp, top = 4.dp, bottom = 10.dp)
                            .panel(StateFill, Round.medium)
                            .clip(Round.medium),
                    ) {
                        InboxPane(assistant, aUi, lor, on, inboxScroll)
                    }
                }
            } else {
                val queueLabel = if (assistant.openWork.isNotEmpty()) "Queue (${assistant.openWork.size})" else "Queue"
                val inboxLabel = if (assistant.unread > 0) "Inbox (${assistant.unread})" else "Inbox"
                Segmented(
                    options = listOf(queueLabel, inboxLabel),
                    chosen = subTab,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                    anchor = { if (it == 0) "assistant-tab-queue" else "assistant-tab-inbox" },
                ) { subTab = it }
                Box(Modifier.weight(1f).fillMaxWidth()) {
                    if (subTab == 0) {
                        ScrollColumn(queueScroll, Modifier.fillMaxWidth(), bottom = 32.dp, grid) {
                            QueuePane(assistant, aUi, lor, on, filter) { filter = it }
                        }
                    } else {
                        InboxPane(assistant, aUi, lor, on, inboxScroll)
                    }
                }
            }
        }
    }
}

@Composable
private fun AssistantTopBar(assistant: LorAssistant, refreshing: Boolean, onRefresh: () -> Unit) {
    val summary = remember(assistant) { assistantSummaryLine(assistant) }
    Row(
        Modifier
            .fillMaxWidth()
            .padding(start = 18.dp, end = 12.dp, top = 12.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f).padding(end = 8.dp)) {
            Text("ASSISTANT", style = Type.headline, maxLines = 1)
            Text(summary, style = SmallText, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Box(Modifier.labAnchor("assistant-refresh")) {
            Pill(if (refreshing) "Refreshing…" else "Refresh", enabled = !refreshing, onClick = onRefresh)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun QueuePane(
    assistant: LorAssistant,
    aUi: AssistantUi,
    lor: LorUi,
    on: PanelActions,
    filter: QueueFilter,
    onFilter: (QueueFilter) -> Unit,
) {
    val openCount = assistant.openWork.size
    val closedCount = assistant.closedWork.size
    FlowRow(
        Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        for (f in QueueFilter.entries) {
            val count = when (f) {
                QueueFilter.OPEN -> openCount
                QueueFilter.HISTORY -> closedCount
                QueueFilter.ALL -> assistant.work.size
            }
            Pill(
                text = "${f.label} ($count)",
                primary = filter == f,
                chip = true,
                onClick = { onFilter(f) },
            )
        }
    }

    val shown = when (filter) {
        QueueFilter.OPEN -> assistant.openWork
        QueueFilter.HISTORY -> assistant.closedWork
        QueueFilter.ALL -> assistant.work
    }

    if (shown.isEmpty()) {
        SectionCard("Work queue") {
            Unseen(
                when (filter) {
                    QueueFilter.OPEN -> if (closedCount > 0) "No open assistant work. Switch to Done ($closedCount) to view history." else "No assistant work queued."
                    QueueFilter.HISTORY -> "No finished or dismissed work yet."
                    QueueFilter.ALL -> "No assistant work yet."
                },
            )
        }
        return
    }

    if (filter == QueueFilter.OPEN) {
        val groups = listOf(
            "Needs you" to shown.filter { it.state == WorkState.NEEDS_YOU },
            "Proposed" to shown.filter { it.state == WorkState.PROPOSED },
            "Running & Ready" to shown.filter { it.state == WorkState.RUNNING || it.state == WorkState.READY },
            "Later" to shown.filter { it.state == WorkState.LATER },
        ).filter { it.second.isNotEmpty() }
        for ((title, items) in groups) {
            SectionHeader(title, items.size.toString())
            items.forEach { w -> key(w.id) { WorkCard(w, aUi, lor, on) } }
        }
    } else {
        SectionHeader("Work queue", shown.size.toString())
        shown.forEach { w -> key(w.id) { WorkCard(w, aUi, lor, on) } }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WorkCard(work: LorAssistant.Work, aUi: AssistantUi, lor: LorUi, on: PanelActions) {
    val busy = work.id in aUi.busy
    val failure = aUi.failures[work.id]
    val stateColor = workStateColor(work.state)
    val priorityColor = workPriorityColor(work.priority)
    val zone = lor.home?.zone ?: lor.zone
    val timeText = formatClockOrDate(work.updatedAt, lor.now, zone)

    Column(
        Modifier
            .padding(horizontal = 10.dp, vertical = 5.dp)
            .fillMaxWidth()
            .panel(StateFill)
            .alpha(if (busy) 0.65f else 1f)
            .labAnchor("work:${work.id}")
            .padding(horizontal = 16.dp, vertical = 12.dp),
    ) {
        // Metadata header: state, priority, project, timestamp
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(7.dp).background(stateColor, CircleShape))
            Spacer(Modifier.width(7.dp))
            Text(work.state.label.uppercase(), style = Type.label.copy(color = stateColor))
            Text(" · ", style = Type.label.copy(color = Dim))
            Text(work.priority.label.uppercase(), style = Type.label.copy(color = priorityColor))
            work.project?.let { proj ->
                Text(" · ", style = Type.label.copy(color = Dim))
                Text(proj, style = Type.label.copy(color = Mute), maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
            }
            Spacer(Modifier.weight(1f))
            if (timeText.isNotEmpty()) {
                Text(timeText, style = SmallText.copy(color = Dim))
            }
        }

        // Title
        Text(
            work.title,
            style = BodyText.copy(fontSize = 16.sp, fontWeight = FontWeight.Medium),
            modifier = Modifier.padding(top = 6.dp),
        )

        // Reason (why)
        if (work.why.isNotBlank()) {
            Text(
                work.why,
                style = SmallText.copy(color = Mute, lineHeight = 18.sp),
                modifier = Modifier.padding(top = 4.dp),
            )
        }

        // Result (when present, e.g., done work)
        work.result?.takeIf { it.isNotBlank() }?.let { res ->
            Column(
                Modifier
                    .padding(top = 8.dp)
                    .fillMaxWidth()
                    .background(Well, Round.small)
                    .border(1.dp, Line, Round.small)
                    .padding(horizontal = 10.dp, vertical = 8.dp),
            ) {
                Text("RESULT", style = Type.label.copy(color = Cy))
                Text(res, style = SmallText.copy(color = Txt), modifier = Modifier.padding(top = 2.dp))
            }
        }

        // Source & Worker links
        val linkThread = parseT3ThreadLink(work.sourceLink)?.second
        val distinctSourceThread = work.sourceThread?.takeIf { linkThread == null || it != linkThread }
        val hasLinks = distinctSourceThread != null || work.sourceLink != null || work.workerThread != null
        if (hasLinks) {
            FlowRow(
                Modifier.padding(top = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                work.sourceLink?.let { link ->
                    SourceLinkChip(if (linkThread != null) "Source thread" else "Source link") { on.openLink(link, Tap.CARD) }
                }
                distinctSourceThread?.let { tid ->
                    SourceLinkChip("Source thread") { on.openThread(tid, Tap.CARD) }
                }
                work.workerThread?.let { tid ->
                    SourceLinkChip("Worker thread") { on.openThread(tid, Tap.CARD) }
                }
            }
        }

        // Inline answer composer for `needs_you`
        if (work.state.canAnswer) {
            val answerDraft = aUi.answerDrafts[work.id].orEmpty()
            Column(Modifier.padding(top = 10.dp)) {
                Field(
                    value = answerDraft,
                    placeholder = "Answer to unblock and queue…",
                    maxLines = 4,
                    onChange = { on.assistant.editAnswer(work.id, it) },
                )
                Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.End) {
                    Pill(
                        text = if (busy) "Sending…" else "Answer & Queue",
                        primary = true,
                        enabled = !busy && answerDraft.isNotBlank(),
                    ) {
                        on.assistant.act(work, AssistantAction.Answer(work.id, work.version, answerDraft.trim()))
                    }
                }
            }
        }

        // State-appropriate action controls
        val hasActions = work.state.canApprove || work.state.canLater || work.state.canDismiss || work.state.canChangePriority
        if (hasActions) {
            var priorityMenu by remember(work.id) { mutableStateOf(false) }
            FlowRow(
                Modifier.padding(top = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                if (work.state.canApprove) {
                    Pill(
                        text = "Approve",
                        primary = work.state == WorkState.PROPOSED,
                        enabled = !busy,
                    ) {
                        on.assistant.act(work, AssistantAction.Approve(work.id, work.version))
                    }
                }
                if (work.state.canLater) {
                    Pill(text = "Later", enabled = !busy) {
                        on.assistant.act(work, AssistantAction.Later(work.id, work.version))
                    }
                }
                if (work.state.canDismiss) {
                    Pill(text = "Dismiss", enabled = !busy) {
                        on.assistant.act(work, AssistantAction.Dismiss(work.id, work.version))
                    }
                }
                if (work.state.canChangePriority) {
                    Box {
                        Pill(text = "Priority: ${work.priority.label}", enabled = !busy) {
                            priorityMenu = true
                        }
                        DropdownMenu(priorityMenu, { priorityMenu = false }, containerColor = Raised, shape = Round.medium) {
                            for (p in WorkPriority.entries) {
                                MenuItem(if (p == work.priority) "${p.label} (current)" else p.label) {
                                    priorityMenu = false
                                    if (p != work.priority) {
                                        on.assistant.act(work, AssistantAction.Priority(work.id, work.version, p))
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        failure?.let {
            Text(it, style = SmallText.copy(color = Bad), modifier = Modifier.padding(top = 6.dp))
        }
    }
}

@Composable
private fun SourceLinkChip(label: String, onClick: () -> Unit) {
    Row(
        Modifier
            .heightIn(min = 36.dp)
            .clip(Round.small)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 4.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, style = SmallText.copy(color = Cy, fontWeight = FontWeight.Medium))
    }
}

@Composable
private fun InboxPane(
    assistant: LorAssistant,
    aUi: AssistantUi,
    lor: LorUi,
    on: PanelActions,
    scroll: androidx.compose.foundation.ScrollState,
) {
    val latestId = assistant.latestUnreadMessageId
    val readBusy = AssistantUi.READ_KEY in aUi.busy
    val sendBusy = AssistantUi.SEND_KEY in aUi.busy
    val readFailure = aUi.failures[AssistantUi.READ_KEY]
    val sendFailure = aUi.failures[AssistantUi.SEND_KEY]
    val replyTarget = aUi.replyToId?.let { id -> assistant.messages.firstOrNull { it.id == id } }

    // Scroll to the latest message when the message count grows.
    LaunchedEffect(assistant.messages.size) {
        if (assistant.messages.isNotEmpty()) {
            scroll.scrollTo(scroll.maxValue)
        }
    }

    Column(Modifier.fillMaxSize()) {
        // Inbox status & Mark read bar
        Row(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                if (assistant.unread > 0) {
                    Box(Modifier.padding(end = 7.dp).size(7.dp).background(Or, CircleShape))
                    Text("${assistant.unread} unread", style = Type.title.copy(color = Or))
                } else {
                    Text("INBOX · ALL READ", style = Type.title.copy(color = Mute))
                }
            }
            if (assistant.unread > 0 && latestId != null) {
                Pill(if (readBusy) "Marking…" else "Mark read", enabled = !readBusy) {
                    on.assistant.markRead(latestId)
                }
            }
        }
        readFailure?.let {
            Text(it, style = SmallText.copy(color = Bad), modifier = Modifier.padding(horizontal = 16.dp, vertical = 2.dp))
        }

        // Messages list (oldest first)
        Column(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(scroll)
                .padding(horizontal = 10.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (assistant.messages.isEmpty()) {
                Box(Modifier.fillMaxWidth().padding(vertical = 32.dp, horizontal = 16.dp), contentAlignment = Alignment.Center) {
                    Text(
                        "No assistant messages yet. Send a message below to talk with your assistant in LoR.",
                        style = SmallText,
                    )
                }
            } else {
                val zone = lor.home?.zone ?: lor.zone
                assistant.messages.forEach { msg ->
                    key(msg.id) {
                        MessageBubble(
                            message = msg,
                            selectedForReply = aUi.replyToId == msg.id,
                            now = lor.now,
                            zone = zone,
                            onReply = { on.assistant.selectReplyTo(if (aUi.replyToId == msg.id) null else msg.id) },
                            onOpenThread = msg.thread?.let { tid -> { on.openThread(tid, Tap.CARD) } },
                        )
                    }
                }
            }
            Spacer(Modifier.height(4.dp))
        }

        // Reply composer pinned at bottom
        Column(
            Modifier
                .fillMaxWidth()
                .background(Well)
                .border(1.dp, Line)
                .padding(horizontal = 12.dp, vertical = 8.dp),
        ) {
            if (replyTarget != null) {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .padding(bottom = 6.dp)
                        .background(Raised, Round.small)
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "Replying to: ${replyTarget.text.replace('\n', ' ').take(72)}",
                        style = SmallText.copy(color = Txt),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        "Clear",
                        style = SmallText.copy(color = Or, fontWeight = FontWeight.Medium),
                        modifier = Modifier
                            .padding(start = 10.dp)
                            .clickable(role = Role.Button) { on.assistant.selectReplyTo(null) },
                    )
                }
            }
            sendFailure?.let {
                Text(it, style = SmallText.copy(color = Bad), modifier = Modifier.padding(bottom = 6.dp))
            }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
                Box(Modifier.weight(1f)) {
                    Field(
                        value = aUi.draft,
                        placeholder = "Message assistant…",
                        maxLines = 4,
                        onChange = on.assistant.editDraft,
                    )
                }
                Spacer(Modifier.width(8.dp))
                Box(Modifier.labAnchor("assistant-send")) {
                    Pill(
                        text = if (sendBusy) "Sending…" else "Send",
                        primary = true,
                        enabled = !sendBusy && aUi.draft.isNotBlank(),
                        onClick = on.assistant.send,
                    )
                }
            }
        }
    }
}

@Composable
private fun MessageBubble(
    message: LorAssistant.Message,
    selectedForReply: Boolean,
    now: Instant,
    zone: String,
    onReply: () -> Unit,
    onOpenThread: (() -> Unit)?,
) {
    val fromOwner = message.direction == MessageDirection.IN
    val isUnreadOut = !fromOwner && !message.read
    val timeText = formatClockOrDate(message.t, now, zone)
    val cardMod = when {
        selectedForReply -> Modifier.selection(Round.medium)
        fromOwner -> Modifier.background(Or.copy(alpha = 0.08f), Round.medium).border(1.dp, Or.copy(alpha = 0.35f), Round.medium)
        isUnreadOut -> Modifier.background(Raised, Round.medium).border(1.dp, Or.copy(alpha = 0.6f), Round.medium)
        else -> Modifier.panel(StateFill, Round.medium)
    }

    Column(
        Modifier
            .fillMaxWidth()
            .padding(start = if (fromOwner) 28.dp else 0.dp, end = if (fromOwner) 0.dp else 28.dp)
            .then(cardMod)
            .labAnchor("msg:${message.id}")
            .padding(horizontal = 14.dp, vertical = 10.dp),
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            if (isUnreadOut) {
                Box(Modifier.padding(end = 6.dp).size(6.dp).background(Or, CircleShape))
            }
            Text(
                if (fromOwner) "YOU" else "ASSISTANT",
                style = Type.label.copy(color = if (fromOwner) Or else if (isUnreadOut) Or else Cy),
            )
            if (isUnreadOut) {
                Text(" · NEW", style = Type.label.copy(color = Or))
            }
            Spacer(Modifier.weight(1f))
            if (timeText.isNotEmpty()) {
                Text(timeText, style = SmallText.copy(color = Dim))
            }
        }
        Text(
            message.text,
            style = BodyText.copy(lineHeight = 21.sp),
            modifier = Modifier.padding(top = 4.dp),
        )
        Row(
            Modifier.fillMaxWidth().padding(top = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            onOpenThread?.let { open ->
                Text(
                    "Open thread",
                    style = SmallText.copy(color = Cy, fontWeight = FontWeight.Medium),
                    modifier = Modifier
                        .heightIn(min = 32.dp)
                        .clickable(role = Role.Button, onClick = open)
                        .padding(vertical = 4.dp),
                )
            }
            Text(
                if (selectedForReply) "Replying" else "Reply",
                style = SmallText.copy(color = if (selectedForReply) Or else Mute, fontWeight = FontWeight.Medium),
                modifier = Modifier
                    .heightIn(min = 32.dp)
                    .clickable(role = Role.Button, onClick = onReply)
                    .padding(vertical = 4.dp),
            )
        }
    }
}

/**
 * Compact Assistant integration card for My Day / Today (in both the LoR app and the Home launcher's
 * My Day panel): surfaces unread messages and work needing a decision, with one-tap access to the
 * full Assistant destination.
 */
@Composable
internal fun AssistantSummaryCard(lor: LorUi, on: PanelActions, navigate: ((DayPage) -> Unit)?) {
    val assistant = lor.assistant.value ?: return
    val unread = assistant.unread
    val needsYou = assistant.needsYouCount
    val proposed = assistant.proposedCount
    val open = assistant.openWork.size
    val hasAttention = unread > 0 || needsYou > 0 || proposed > 0
    val openDestination = { if (navigate != null) navigate(DayPage.ASSISTANT) else on.openAssistant() }

    // On My Day inside Home (navigate == null), always provide the entry point; inside the app's
    // Today tab (which already has the bottom Assistant tab), show whenever there is attention or open work.
    if (!hasAttention && open == 0 && navigate != null) return

    val badge = listOfNotNull(
        unread.takeIf { it > 0 }?.let { "$it unread" },
        needsYou.takeIf { it > 0 }?.let { "$it needs you" },
        proposed.takeIf { it > 0 }?.let { "$it proposed" },
        open.takeIf { !hasAttention && it > 0 }?.let { "$it open" },
    ).joinToString(" · ").ifEmpty { "All clear" }

    Column(
        Modifier
            .padding(horizontal = 10.dp, vertical = 6.dp)
            .fillMaxWidth()
            .panel(StateFill)
            .clip(Round.medium)
            .clickable(role = Role.Button, onClickLabel = "Open Assistant", onClick = openDestination)
            .labAnchor("my-day-assistant")
            .padding(horizontal = 18.dp, vertical = 12.dp),
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            if (hasAttention) {
                Box(Modifier.padding(end = 8.dp).size(7.dp).background(Or, CircleShape))
            }
            Text("ASSISTANT", style = Type.title.copy(color = Txt, fontWeight = FontWeight.SemiBold), modifier = Modifier.weight(1f))
            Text(badge, style = SmallText.copy(color = if (hasAttention) Or else Mute))
        }
        val previewMsg = assistant.latestUnreadAssistantMessage
        val topWork = assistant.work.firstOrNull { it.state == WorkState.NEEDS_YOU }
            ?: assistant.work.firstOrNull { it.state == WorkState.PROPOSED }
            ?: assistant.openWork.firstOrNull()
        if (previewMsg != null) {
            Text(
                previewMsg.text.replace('\n', ' '),
                style = BodyText,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(top = 6.dp),
            )
        }
        if (topWork != null) {
            Text(
                "${topWork.state.label}: ${topWork.title}",
                style = SmallText.copy(color = if (previewMsg == null) Txt else Mute),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(top = 4.dp),
            )
        }
        Text(
            "Open Assistant",
            style = Type.button.copy(color = Or, fontSize = 14.sp),
            modifier = Modifier.padding(top = 8.dp),
        )
    }
}

/** Concise one-line status summary for the Assistant header. */
internal fun assistantSummaryLine(assistant: LorAssistant): String {
    val parts = listOfNotNull(
        assistant.unread.takeIf { it > 0 }?.let { "$it unread" },
        assistant.needsYouCount.takeIf { it > 0 }?.let { "$it needs you" },
        assistant.proposedCount.takeIf { it > 0 }?.let { "$it proposed" },
        assistant.runningCount.takeIf { it > 0 }?.let { "$it running" },
        assistant.readyCount.takeIf { it > 0 }?.let { "$it ready" },
    )
    return if (parts.isEmpty()) "All clear · Queue & Inbox" else parts.joinToString(" · ")
}

private fun workStateColor(state: WorkState): Color = when (state) {
    WorkState.NEEDS_YOU, WorkState.PROPOSED -> Or
    WorkState.RUNNING, WorkState.READY -> Cy
    WorkState.LATER -> Mute
    WorkState.DONE, WorkState.DISMISSED -> Dim
}

private fun workPriorityColor(priority: WorkPriority): Color = when (priority) {
    WorkPriority.HIGH -> Or
    WorkPriority.NORMAL -> Mute
    WorkPriority.LOW -> Dim
}

private fun formatClockOrDate(at: Instant, now: Instant, zone: String): String =
    if (LocalClock.date(at, zone) == LocalClock.date(now, zone)) LocalClock.time(at, zone)
    else "${LocalClock.dayMonth(at, zone)} ${LocalClock.time(at, zone)}"
