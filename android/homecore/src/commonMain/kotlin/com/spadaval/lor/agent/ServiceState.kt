package com.spadaval.lor.agent

import kotlinx.serialization.Serializable
import kotlin.time.Instant

/*
 * Where a service the launcher reads stands (lor-r36x), and what a page says about it. LoR and T3
 * each have one: the app's `LorClient`, `LorReads` and `AgentModel` say it, the lab reads it from a
 * fixture, and a page turns it into one thing at most ([Gates]): a full-page card when it has
 * nothing to show, or a banner over what it last read. No section says why it is empty, and no
 * page shows a reply's own error text.
 */

/** A service as the phone last found it. */
@Serializable
enum class ServiceState {
    /** Nothing to reach it with: no usable LoR address, or T3 never paired. Settings fixes it. */
    Unconfigured,

    /** It answered and refused this phone: LoR's access check, or a T3 pairing that was revoked. Settings fixes it. */
    AuthRequired,

    /** It didn't answer, or answered with a failure of its own. Trying again may fix it. */
    Offline,

    /** The last read worked. */
    Ready,
}

/** What a page draws about its service: nothing, a wait, a full-page card, or a banner. */
sealed interface PageGate {
    /** Read and current: the page as it is. */
    data object Open : PageGate

    /** Nothing read yet and the first read is under way: one quiet line. */
    data object Loading : PageGate

    /** Nothing was ever read and the service isn't [ServiceState.Ready]: one full-page card, and nothing else. */
    data class Blocked(val state: ServiceState) : PageGate

    /** Something was read at [since] and the service isn't [ServiceState.Ready] now: one banner over it. */
    data class Stale(val since: Instant?) : PageGate
}

/** A full-page card's words and its one action. */
data class GateCopy(val title: String, val body: String, val action: String, val does: GateAction)

/** What a full-page card's button does. Pairing is in Settings, so [SETTINGS] covers it. */
enum class GateAction { SETTINGS, RETRY }

/** Each page's gate, and the words on it. Pure. */
object Gates {
    /** My Day's: `/device/home` is what the page can't do without; the lists only add to it. */
    fun lor(lor: LorUi): PageGate {
        val home = lor.home
        if (home == null) return when (val s = lor.state) {
            null, ServiceState.Ready -> PageGate.Loading
            else -> PageGate.Blocked(s)
        }
        // A list that failed while home was read is stale too: the banner covers every section shown.
        val behind = listOfNotNull(
            home.now.takeIf { down(lor.state) },
            lor.tasks.at.takeIf { lor.tasks.value != null && down(lor.tasks.state) },
            lor.people.at.takeIf { lor.people.value != null && down(lor.people.state) },
        )
        val any = down(lor.state) || (lor.tasks.value != null && down(lor.tasks.state)) || (lor.people.value != null && down(lor.people.state))
        return if (any) PageGate.Stale(behind.minOrNull()) else PageGate.Open
    }

    /** The Assistant destination's gate: `/device/assistant` is its source. */
    fun assistant(lor: LorUi): PageGate {
        val a = lor.assistant
        if (a.value == null) return when (val s = a.state) {
            null, ServiceState.Ready -> PageGate.Loading
            else -> PageGate.Blocked(s)
        }
        return if (down(a.state)) PageGate.Stale(a.at) else PageGate.Open
    }

    /** The Agent page's: T3's connection, and whether its list of threads ever arrived. */
    fun t3(t3: T3Ui): PageGate {
        val seen = t3.loaded || t3.threads.isNotEmpty() || t3.seenAt != null
        return when (val s = t3.state) {
            ServiceState.Ready -> PageGate.Open
            // Connecting: what was listed before stays as it was, with nothing said.
            null -> if (seen) PageGate.Open else PageGate.Loading
            ServiceState.Offline -> if (seen) PageGate.Stale(t3.seenAt) else PageGate.Blocked(s)
            // Unpaired or refused, nothing listed is this phone's to show any more.
            else -> PageGate.Blocked(s)
        }
    }

    private fun down(state: ServiceState?): Boolean = state != null && state != ServiceState.Ready

    fun lorCopy(state: ServiceState): GateCopy = when (state) {
        ServiceState.Unconfigured -> GateCopy("Connect to LoR", "Add your LoR address in Settings to see your day here.", "Open Settings", GateAction.SETTINGS)
        ServiceState.AuthRequired -> GateCopy("Sign in to LoR", "LoR didn't accept this phone. Check its access details in Settings.", "Open Settings", GateAction.SETTINGS)
        else -> GateCopy("Can't reach LoR", "Check your connection, then try again.", "Retry", GateAction.RETRY)
    }

    fun assistantCopy(state: ServiceState): GateCopy = when (state) {
        ServiceState.Unconfigured -> GateCopy("Connect to LoR", "Add your LoR address in Settings to see the assistant queue and inbox.", "Open Settings", GateAction.SETTINGS)
        ServiceState.AuthRequired -> GateCopy("Sign in to LoR", "LoR didn't accept this phone. Check its access details in Settings.", "Open Settings", GateAction.SETTINGS)
        else -> GateCopy("Can't reach Assistant", "Check your connection to LoR, then try again.", "Retry", GateAction.RETRY)
    }

    fun t3Copy(state: ServiceState): GateCopy = when (state) {
        ServiceState.Unconfigured -> GateCopy("Pair with T3", "Pair this phone in Settings to see your threads and approvals here.", "Pair with T3", GateAction.SETTINGS)
        ServiceState.AuthRequired -> GateCopy("Pair with T3 again", "T3 signed this phone out. Pair it again in Settings.", "Pair with T3", GateAction.SETTINGS)
        else -> GateCopy("Can't reach T3", "Check your connection, then try again.", "Retry", GateAction.RETRY)
    }

    /** One line for a place too small for a card (a block on Home, the capture sheet): what is wrong and where to fix it. */
    fun lorLine(state: ServiceState): String = when (state) {
        ServiceState.Unconfigured -> "LoR isn't set up. Add its address in Settings."
        ServiceState.AuthRequired -> "LoR didn't accept this phone. Check access in Settings."
        else -> "LoR isn't answering."
    }

    fun t3Line(state: ServiceState): String = when (state) {
        ServiceState.Unconfigured -> "T3 isn't paired. Pair it in Settings."
        ServiceState.AuthRequired -> "T3 signed this phone out. Pair it again in Settings."
        else -> "T3 isn't answering."
    }

    /** The banner's words: how old what is shown is, when that is known. Its Retry follows. */
    fun banner(since: Instant?, now: Instant): String = if (since == null) "Not up to date" else "Last updated ${ago(since, now)}"

    /** "just now", "5m ago", "2h ago", "3d ago". */
    fun ago(since: Instant, now: Instant): String {
        val minutes = (now - since).inWholeMinutes
        return when {
            minutes < 1 -> "just now"
            minutes < 60 -> "${minutes}m ago"
            minutes < 48 * 60 -> "${minutes / 60}h ago"
            else -> "${minutes / (24 * 60)}d ago"
        }
    }
}
