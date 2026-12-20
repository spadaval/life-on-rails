package com.spadaval.lor.quicksend

import kotlin.test.*

class SheetStateTest {
    @Test fun pendingNoteDoesNotBlockTaskOrAskAndIncomingTextNeedsAChoice() {
        val ui = SheetUi(initial = "Shared Ask text", note = NoteUi("Newer Note", "Original Note", busy = true))
        for (mode in listOf(CaptureMode.TASK, CaptureMode.ASK)) {
            assertEquals("Task or Ask draft", ui.field(mode, "Task or Ask draft"))
            assertFalse(ui.busy(mode))
        }
        assertEquals("Newer Note", ui.field(CaptureMode.NOTE, "Shared Ask text"))
        assertTrue(ui.busy(CaptureMode.NOTE))
        assertFalse(ui.note.canSave())
        assertEquals("", SheetUi(initial = "Shared text").field(CaptureMode.NOTE, "Task draft"))
        assertEquals("Newer Note", ui.copy(opened = 1).field(CaptureMode.NOTE, ""))
    }
    @Test fun taskSendDoesNotLockNoteAndOnlyResolvedSubmissionAllowsNewSave() {
        val ui = SheetUi(sending = true, note = NoteUi(draft = "An intentional next Note"))
        assertFalse(ui.busy(CaptureMode.NOTE)); assertTrue(ui.busy(CaptureMode.TASK)); assertTrue(ui.busy(CaptureMode.ASK))
        assertTrue(ui.note.canSave())
        assertFalse(ui.note.copy(submitted = "Original").canSave())
        assertFalse(ui.note.copy(draft = "").canSave())
    }
}
