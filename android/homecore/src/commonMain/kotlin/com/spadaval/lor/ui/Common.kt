package com.spadaval.lor.ui

/* The times the app's pages and the timer write. */

/** "3m ago", "2h ago", for [epochMs] seen at [now]; "never" for 0. */
fun ago(epochMs: Long, now: Long): String {
    if (epochMs <= 0) return "never"
    val s = ((now - epochMs) / 1000).coerceAtLeast(0)
    return when {
        s < 90 -> "${s}s ago"
        s < 90 * 60 -> "${s / 60}m ago"
        s < 36 * 3600 -> "${s / 3600}h ago"
        else -> "${s / 86400}d ago"
    }
}

/** "1h 12m", "4m 05s". */
fun elapsed(seconds: Long): String {
    val h = seconds / 3600
    val m = (seconds % 3600) / 60
    val s = seconds % 60
    return if (h > 0) "${h}h ${m.toString().padStart(2, '0')}m" else "${m}m ${s.toString().padStart(2, '0')}s"
}
