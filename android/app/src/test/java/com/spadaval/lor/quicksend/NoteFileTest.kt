package com.spadaval.lor.quicksend

import android.app.Application
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class, manifest = Config.NONE)
class NoteFileTest {
    @Test fun incomingTextIsAnExplicitOfferAndCannotReplaceStoredNote() {
        val context = RuntimeEnvironment.getApplication()
        val record = NoteRecord("Private Note draft", 1)
        NoteFile(context).write(record)
        val incoming = android.content.Intent().putExtra(android.content.Intent.EXTRA_TEXT, "Incoming Task or Ask text")
        assertEquals("Incoming Task or Ask text", QuickSend.text(incoming))
        assertEquals(record, NoteFile(context).read())
        var refusal: String? = null
        QuickSend.save(context, CaptureMode.NOTE, "Cannot bypass Note controls") { refusal = it }
        assertNotNull(refusal)
        assertEquals(record, NoteFile(context).read())
        assertEquals("Internal offered text", QuickSend.text(QuickSend.intent(context, QuickSend.From.HOME, "Internal offered text")))
        assertEquals(record, NoteFile(context).read())
    }
    @Test fun privateAtomicFileReopensExactDraftAndPendingAndRefusesCorruption() {
        val context = RuntimeEnvironment.getApplication()
        val file = File(context.noBackupFilesDir, "quick-capture-note.json")
        file.delete()
        val store = NoteFile(context)
        assertEquals(NoteRecord(), store.read())
        val p = PendingNote("00000000-0000-4000-8000-000000000300", "Original\r\n雪", "fictional-phone", "https://fictional.example:443", 1)
        val record = NoteRecord("Newer 🛤️", 3, p)
        store.write(record)
        assertEquals(record, NoteFile(context).read())
        assertTrue(file.canonicalPath.startsWith(context.noBackupFilesDir.canonicalPath))
        assertFalse(context.getSharedPreferences("lor", 0).contains("quick-capture-note"))
        // An unfinished atomic write must leave the last committed checkpoint recoverable.
        val atomic = android.util.AtomicFile(file)
        val interrupted = atomic.startWrite()
        interrupted.write("partial".toByteArray())
        interrupted.close()
        assertEquals(record, NoteFile(context).read())
        file.writeText("corrupt")
        assertThrows(Exception::class.java) { NoteFile(context).read() }
        assertEquals("corrupt", file.readText())
    }
}
