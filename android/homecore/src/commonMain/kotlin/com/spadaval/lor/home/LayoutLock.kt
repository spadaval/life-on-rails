package com.spadaval.lor.home

/** Locks home (decision lor-73li) or unlocks it; refuses when it is already so. */
fun LayoutFile.setLocked(on: Boolean): LayoutFile {
    if (locked == on) throw LayoutError(if (on) "home is already locked" else "home isn't locked")
    return copy(locked = on)
}
