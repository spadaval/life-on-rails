package com.spadaval.lor.quicksend

/** Separate from Task/Ask fields and their sending flag. Opening this state has no side effects. */
data class NoteUi(
    val draft: String = "",
    val submitted: String? = null,
    val busy: Boolean = false,
    val message: String? = null,
    val reviewRequired: Boolean = false,
    val storageBlocked: Boolean = false,
    val operation: String? = null,
)
class NoteActions(
    val edit: (String) -> Unit = {},
    val save: () -> Unit = {},
    val check: () -> Unit = {},
    val retry: () -> Unit = {},
    val reviewedRetry: () -> Unit = {},
    val retire: () -> Unit = {},
)
