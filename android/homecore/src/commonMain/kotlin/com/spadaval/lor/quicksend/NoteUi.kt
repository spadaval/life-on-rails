package com.spadaval.lor.quicksend

/** Each check has a fresh object. A previous sheet or process cannot approve this check. */
class NoteReview(val instance: String)

/** Separate from Task/Ask fields and their sending flag. Opening this state has no side effects. */
data class NoteUi(
    val draft: String = "",
    val submitted: String? = null,
    val busy: Boolean = false,
    val message: String? = null,
    val review: NoteReview? = null,
    val storageBlocked: Boolean = false,
    val operation: String? = null,
)
class NoteActions(
    val edit: (String) -> Unit = {},
    val save: () -> Unit = {},
    val check: () -> Unit = {},
    val retry: () -> Unit = {},
    val reviewedRetry: (NoteReview) -> Unit = {},
    val retire: () -> Unit = {},
)
