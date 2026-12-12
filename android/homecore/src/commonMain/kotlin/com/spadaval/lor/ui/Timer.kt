package com.spadaval.lor.ui

/*
 * LoR's timer as the phone holds it (lor-q5rj): `/device/state`'s reply, what the timer's card
 * draws from wherever it stands (Home's `timer` block, My Day, the tile's sheet), and the rows its
 * picker lists. Nothing here draws or reads; TimerView.kt draws it.
 */

/** An intent a timer can start under: `/device/state`'s `recent` and `intents`. */
data class TimerIntent(val id: String, val title: String, val type: String = "")

/** A timer that is going: its intent's title (null for none), its own title, when it started and when it was paused, in epoch ms. */
data class RunningTimer(val intent: String?, val title: String?, val startMs: Long, val pausedAtMs: Long? = null, val intentId: String? = null) {
    val name: String get() = if (intent == "Uncategorized" && title != null) title else intent ?: title ?: Timers.UNLABELLED
}

/** LoR's `/device/state` reply. */
data class TimerReply(
    val login: String,
    val running: RunningTimer? = null,
    val recent: List<TimerIntent> = emptyList(),
    val intents: List<TimerIntent> = emptyList(),
) {
    val choices: TimerChoices get() = TimerChoices(recent, intents)
}

object Timers {
    /** The one name for a timer under no intent and with no title, as the server's `runningName` says it. */
    const val UNLABELLED = "Unlabelled"
}

/** The timer that is going, as its card draws it: its [name], when it started, and when it was paused (null while it runs). */
data class TimerRun(val name: String, val startMs: Long, val pausedAtMs: Long? = null) {
    val paused: Boolean get() = pausedAtMs != null

    /** Seconds on the clock at [nowMs]: a paused timer stands where it was paused. */
    fun seconds(nowMs: Long): Long = (((pausedAtMs ?: nowMs) - startMs) / 1000).coerceAtLeast(0)
}

/**
 * What the timer's card draws. [read] is false until LoR has answered once; [down] says, in plain
 * words, why it can't be read, and is what ends the wait: a read that fails never leaves the card
 * saying it is still reading. [failure] is why the last write failed. [ticks] is off in the lab,
 * whose clock stands still.
 */
data class TimerUi(
    val run: TimerRun? = null,
    val read: Boolean = true,
    val down: String? = null,
    val busy: Boolean = false,
    val failure: String? = null,
    val nowMs: Long = 0,
    val zone: String = "UTC",
    val ticks: Boolean = true,
)

/** The intents the picker offers: those timed most recently, and every one a timer can start under. */
data class TimerChoices(val recent: List<TimerIntent> = emptyList(), val all: List<TimerIntent> = emptyList()) {
    /**
     * The picker's rows for what is typed. With nothing typed: Unlabelled, the recent ones, then the
     * rest. With something typed: every intent whose title has it, those that start with it first,
     * and Unlabelled only when its own name matches.
     */
    fun rows(query: String): TimerRows {
        val q = query.trim()
        val recentOnce = recent.distinctBy { it.id }
        if (q.isEmpty()) {
            val seen = recentOnce.map { it.id }.toSet()
            return TimerRows(unlabelled = true, recent = recentOnce, rest = all.filterNot { it.id in seen }.distinctBy { it.id })
        }
        val typed = all.associateBy { it.id }
        // A recent intent carries no type; the full list's entry does.
        val found = (recentOnce.map { typed[it.id] ?: it } + all).distinctBy { it.id }.filter { it.title.contains(q, ignoreCase = true) }
        val (starts, holds) = found.partition { it.title.startsWith(q, ignoreCase = true) }
        return TimerRows(unlabelled = Timers.UNLABELLED.contains(q, ignoreCase = true), recent = emptyList(), rest = starts + holds)
    }
}

/** The picker's rows: whether Unlabelled is offered, the [recent] intents under their own head, and the [rest]. */
data class TimerRows(val unlabelled: Boolean, val recent: List<TimerIntent>, val rest: List<TimerIntent>) {
    val isEmpty: Boolean get() = !unlabelled && recent.isEmpty() && rest.isEmpty()
}

/**
 * What the timer's taps ask for. [start] takes an intent's id (null for Unlabelled) and the typed
 * title, and tells [done] null when LoR took it, else why not, so the picker keeps what was typed
 * when a start fails. [pause] true pauses, false resumes. [choices] is read while the picker is
 * open: null while that read runs.
 */
class TimerActions(
    val start: (intentId: String?, title: String, done: (String?) -> Unit) -> Unit = { _, _, done -> done(null) },
    val pause: (Boolean) -> Unit = {},
    val stop: () -> Unit = {},
    val retry: () -> Unit = {},
    val choices: @androidx.compose.runtime.Composable () -> TimerChoicesRead? = { null },
)

/** A finished read of the picker's intents: the [choices], or why they couldn't be read. */
data class TimerChoicesRead(val choices: TimerChoices? = null, val error: String? = null)
