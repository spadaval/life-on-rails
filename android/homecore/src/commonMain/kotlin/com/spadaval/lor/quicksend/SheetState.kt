package com.spadaval.lor.quicksend

/** The shared sheet's edit/send rules. Note never uses the transient Task/Ask field or lock. */
fun SheetUi.field(mode: CaptureMode, transientText: String): String = if (mode == CaptureMode.NOTE) note.draft else transientText
fun SheetUi.busy(mode: CaptureMode): Boolean = if (mode == CaptureMode.NOTE) note.busy else sending
fun NoteUi.canSave(): Boolean = draft.isNotEmpty() && submitted == null

/** A completion belongs to one opening and one edit, even if the text was changed and undone. */
internal data class SheetEdit(val opened: Int, val mode: CaptureMode, val generation: Long)
internal class SheetLifetime(var active: Boolean = true)
