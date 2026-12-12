package com.spadaval.lor.net

import com.spadaval.lor.ui.RunningTimer
import com.spadaval.lor.ui.TimerIntent
import com.spadaval.lor.ui.TimerReply
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

/** `/device/state`'s reply as the tab reads it; JSON's null and blank strings are none. */
internal fun timerReply(s: JSONObject): TimerReply {
    fun JSONObject.text(key: String) = optString(key).takeUnless { it.isBlank() || it == "null" }
    fun intents(a: JSONArray?, typed: Boolean) = (0 until (a?.length() ?: 0)).map { i ->
        val o = a!!.getJSONObject(i)
        TimerIntent(o.getString("id"), o.getString("title"), if (typed) o.getString("type") else "")
    }
    val running = s.optJSONObject("running")?.let { r ->
        RunningTimer(
            intent = r.text("intent"),
            intentId = r.text("intent_id"),
            title = r.text("title"),
            startMs = Instant.parse(r.getString("t_start")).toEpochMilli(),
            pausedAtMs = r.text("paused_at")?.let { Instant.parse(it).toEpochMilli() },
        )
    }
    return TimerReply(s.optString("login"), running, intents(s.optJSONArray("recent"), typed = false), intents(s.optJSONArray("intents"), typed = true))
}
