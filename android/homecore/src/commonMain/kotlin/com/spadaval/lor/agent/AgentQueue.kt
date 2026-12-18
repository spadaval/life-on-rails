package com.spadaval.lor.agent

import com.spadaval.lor.t3.PendingRequest
import com.spadaval.lor.t3.T3Thread
import com.spadaval.lor.t3.ThreadState
import kotlin.time.Duration
import kotlin.time.Duration.Companion.hours
import kotlin.time.Instant

/** One T3 card in the queue: what the thread waits on Sumeet for, and the request to act on. */
data class T3Card(
    val kind: Kind,
    val thread: T3Thread,
    val request: PendingRequest?,
    val pending: Int = if (request == null) 0 else 1,
) {
    enum class Kind(val label: String) { APPROVAL("Approval"), QUESTION("Question"), FAILED("Failed") }

    val project: String get() = request?.source?.project ?: thread.projectTitle
    val title: String get() = request?.source?.title ?: thread.title
    val detail: String? get() {
        if (kind == Kind.FAILED) return thread.lastError
        val origin = request?.source?.let { if (it.sideChat) "Side chat" else "Subagent" }
        val operation = request?.takeUnless { it.isQuestion }?.kind?.replace('_', ' ')
        return listOfNotNull(
            when (operation) {
                "command", "command execution" -> "Check command and target in T3"
                else -> operation?.replaceFirstChar { it.uppercaseChar() }
            },
            origin?.let { "$it in ${thread.title}" },
            "$pending requests".takeIf { pending > 1 },
        ).joinToString(" · ").ifEmpty { null }
    }

    val key: String get() = request?.requestId ?: "failed:${thread.id}"
}

/**
 * What the agent page lists from T3's shell. Pure.
 *
 * The queue is approvals, then questions, then failures, each most recently updated first (the
 * shell's order). A thread is one card, for its first open request; requests the page has already
 * answered are skipped, so a card clears as soon as its call succeeds instead of waiting for the shell.
 * A failure shows for [FAILED_FOR] after its thread last changed, so an old one doesn't sit in the
 * queue for good; the T3 app still lists it.
 */
object AgentQueue {
    val FAILED_FOR: Duration = 24.hours

    fun cards(threads: List<T3Thread>, answered: Set<String>, now: Instant): List<T3Card> {
        val cards = threads.mapNotNull { t ->
            val open = t.requests.filter { it.requestId !in answered }.distinctBy { it.requestId }
            val approval = open.firstOrNull { !it.isQuestion }
            val question = open.firstOrNull { it.isQuestion }
            when {
                approval != null -> T3Card(T3Card.Kind.APPROVAL, t, approval, open.size)
                question != null -> T3Card(T3Card.Kind.QUESTION, t, question, open.size)
                t.state == ThreadState.FAILED && recent(t, now) -> T3Card(T3Card.Kind.FAILED, t, null)
                else -> null
            }
        }
        return cards.sortedBy { it.kind.ordinal }
    }

    /** One action at a time per conversation. Counts include its other unanswered requests. */
    class Sections(cards: List<T3Card>, current: Boolean) {
        val requests = cards.filter { it.request != null }
        val failures = cards.filter { it.request == null }
        val count = if (current) requests.sumOf { it.pending } else null
    }

    /** Threads with a turn under way and nothing waiting on Sumeet. */
    fun running(threads: List<T3Thread>): List<T3Thread> = threads.filter { it.state == ThreadState.RUNNING }

    private fun recent(t: T3Thread, now: Instant): Boolean =
        runCatching { Instant.parse(t.updatedAt) }.getOrNull()?.let { now - it <= FAILED_FOR } ?: true
}
