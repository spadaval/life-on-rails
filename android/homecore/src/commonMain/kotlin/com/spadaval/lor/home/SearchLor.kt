package com.spadaval.lor.home

import com.spadaval.lor.lor.LorFind
import com.spadaval.lor.lor.LorFound
import com.spadaval.lor.lor.LorRows
import kotlinx.datetime.LocalDate

/*
 * LoR's block in the drawer's search (lor-uh4l): what LoR found for the text, each with its
 * buttons (Start, Log, Open), then Add (the words as a task, with the date read from them) and Ask
 * Agent. Go never takes one of these: Go opens what the phone found, and a LoR row acts only on
 * its own tap. A verb ("start gym", "add …") puts the block nearest the field; several hits that
 * could take the verb are drawn as choices under "Which one?", and none is taken for the owner.
 */

/** The shortest query LoR is asked about: one letter finds too much to be worth the round trip. */
const val LOR_MIN_QUERY = 2

/** Whether the drawer asks LoR about [query]. */
fun asksLor(query: String): Boolean = query.trim().length >= LOR_MIN_QUERY

/** What Add would make, in words: "Add task “Call the plumber” · due 18 Dec · for Home". */
fun captureWords(c: LorFind.Capture): String = buildString {
    append("Add task “${c.title}”")
    c.due?.let { runCatching { LocalDate.parse(it) }.getOrNull() }?.let { append(" · due ${LorRows.shortDate(it)}") }
    c.parentName?.let { append(" · for $it") }
    if (c.agent) append(" · the agent's")
    c.waitingOnName?.let { append(" · waiting on $it") }
}

/**
 * The block's entries, for a grid laid out bottom up (the first nearest the field): its rows, then
 * its header. [askedElsewhere] is true when the empty search's own rows already offer the agent;
 * words that start with "ask" still get LoR's row, which asks without the verb.
 * Nothing while LoR's answer is on its way, or when it is for older text than [typed].
 */
internal fun lorEntries(found: LorFound?, typed: String, askedElsewhere: Boolean): List<Entry> {
    if (found == null || found.query != typed || !asksLor(typed)) return emptyList()
    return when (found) {
        is LorFound.Waiting -> emptyList()
        is LorFound.Failed -> listOf(
            Entry.Note("${found.why} Only what's on the phone shows.", "lor:offline"),
            Entry.Header("LoR", "lor:h"),
        )
        is LorFound.Read -> {
            val f = found.find
            val hits = f.hits.map { Entry.LorHit(it, "lor:${it.kind}:${it.id}") }
            val make = listOfNotNull(
                f.capture?.let { Entry.LorMake(LorMakeKind.ADD, captureWords(it), it, null, "lor:add") },
                f.ask?.takeUnless { askedElsewhere && f.verb != "ask" }?.let { Entry.LorMake(LorMakeKind.ASK, "Ask the agent “$it”", null, it, "lor:ask") },
            )
            val rows = if (f.verb == "add" || f.verb == "ask") make + hits else hits + make
            if (rows.isEmpty()) emptyList()
            else rows + Entry.Header(
                if (f.choices) "Which one?" else "LoR",
                "lor:h",
                when {
                    f.choices -> "${f.hits.size} can ${f.verb}"
                    !f.fits -> "nothing to ${f.verb}"
                    else -> null
                },
            )
        }
    }
}

/** Whether LoR found something for [typed], so the phone's "Nothing matches" line would mislead. */
internal fun lorFoundAny(found: LorFound?, typed: String): Boolean =
    found is LorFound.Read && found.query == typed && asksLor(typed) && found.find.hits.isNotEmpty()

/** The two rows that make something new from the words. */
enum class LorMakeKind { ADD, ASK }

/** Whether LoR's block goes nearest the field: when the words start with what to do. */
internal fun lorFirst(found: LorFound?): Boolean = (found as? LorFound.Read)?.find?.verb != null
