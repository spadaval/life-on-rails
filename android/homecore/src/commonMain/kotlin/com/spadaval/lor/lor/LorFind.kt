package com.spadaval.lor.lor

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/*
 * Find or act in the launcher's search (lor-uh4l): `GET /device/search?q=`, LoR's answer to what
 * was typed. What exists (goals, projects, habits, tasks, people, notes), each with what it can do,
 * and the task an explicit Add would make and the words Ask Agent would carry. Reading it changes
 * nothing; each action is the owner's own tap.
 */
data class LorFind(
    val query: String,
    /** The action the first word asked for ("start gym"): start, log, open, add or ask; null for none. */
    val verb: String?,
    /** What was searched for: the query without its verb. */
    val term: String,
    val hits: List<Hit>,
    /** The hits can all take the verb's action; false when none could and these are what was found instead. */
    val fits: Boolean,
    /** More than one hit can take the verb's action: they are choices, and none is taken. */
    val choices: Boolean,
    val capture: Capture?,
    val ask: String?,
) {
    data class Hit(
        /** goal, project, habit, task, metric, person or note. */
        val kind: String,
        val id: String,
        val title: String,
        val sub: String,
        /** Where it opens on the dashboard. */
        val path: String,
        /** Of start, log and open. */
        val actions: Set<String>,
    )

    /** The task Add would create: its title, its due date ("2026-12-18") and what it counts toward, as read from the words. */
    data class Capture(
        val title: String,
        val due: String?,
        val parentId: String?,
        val parentName: String?,
        /** `@agent` in the words: the agent's task. */
        val agent: Boolean = false,
        /** `@Person` in the words: waiting on them. */
        val waitingOnId: String? = null,
        val waitingOnName: String? = null,
    )

    companion object {
        /** Reads the reply as the server sends it. Throws on a reply that doesn't read. */
        fun read(o: JsonObject): LorFind = LorFind(
            query = o.string("query"),
            verb = o.str("verb"),
            term = o.string("term"),
            hits = (o["hits"] as JsonArray).map { e ->
                val h = e.jsonObject
                Hit(h.string("kind"), h.string("id"), h.string("title"), h.string("sub"), h.string("path"), h.getValue("actions").jsonArray.map { it.jsonPrimitive.content }.toSet())
            },
            fits = o["fits"]?.jsonPrimitive?.boolean ?: true,
            choices = o.getValue("choices").jsonPrimitive.boolean,
            capture = o["capture"]?.takeUnless { it is JsonNull }?.jsonObject?.let { c ->
                Capture(c.string("title"), c.str("due"), c.str("parentId"), c.str("parentName"), c.str("assignee") == "agent", c.str("waitingOnId"), c.str("waitingOnName"))
            },
            ask = o.str("ask"),
        )

        private fun JsonObject.string(key: String): String = getValue(key).jsonPrimitive.content
        private fun JsonObject.str(key: String): String? = this[key]?.takeUnless { it is JsonNull }?.jsonPrimitive?.content
    }
}

/** What a tap on a LoR search row asks for. None is taken by typing; each is one tap. */
sealed interface LorAct {
    /** Starts the timer on a goal, project or task (switching from one running). */
    data class Start(val hit: LorFind.Hit) : LorAct
    /** Logs a habit for today. */
    data class Log(val hit: LorFind.Hit) : LorAct
    /** Opens it on LoR's dashboard. */
    data class Open(val hit: LorFind.Hit) : LorAct
    /** Adds the task Add read from the words. */
    data class Add(val capture: LorFind.Capture) : LorAct
    /** Opens Quick Capture on Ask Agent with the words typed in; the sheet's Send sends them. */
    data class Ask(val text: String) : LorAct
}

/** What the launcher has from LoR for the text in the field: nothing yet, LoR's answer, or why LoR couldn't answer. */
sealed interface LorFound {
    val query: String

    data class Waiting(override val query: String) : LorFound
    data class Read(override val query: String, val find: LorFind) : LorFound
    data class Failed(override val query: String, val why: String) : LorFound
}
