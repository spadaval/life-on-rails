package com.spadaval.lor.net

import org.json.JSONObject
import java.time.Instant

/** What `POST /device/task` can do to a task (`deviceTask` in `src/server/device.ts`, decision lor-dofd). */
enum class TaskAction(val wire: String) {
    DONE("done"),
    REOPEN("reopen"),
    SEEN("seen"),
    QUEUE("queue"),
    UNQUEUE("unqueue"),
}

/** `POST /device/task`'s reply: the task after the write. */
data class DeviceTask(
    val id: String,
    val title: String,
    val done: Boolean,
    /** Given to the agent (`assignee = 'agent'`). */
    val agent: Boolean,
    /** When it was queued for the agent's next run; null when not queued. */
    val queuedAt: Instant?,
    val flagged: Boolean,
) {
    companion object {
        fun parse(o: JSONObject) = DeviceTask(
            id = o.getString("id"),
            title = o.getString("title"),
            done = o.getBoolean("done"),
            agent = o.getString("assignee") == "agent",
            queuedAt = str(o, "queued_at")?.let(::time),
            flagged = o.getBoolean("flagged"),
        )
    }
}
