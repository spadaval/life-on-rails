package com.spadaval.lor.quicksend

import android.content.Context
import android.util.AtomicFile
import org.json.JSONObject
import java.io.File

/** No credentials, Task, Ask, screenshot or incoming share enters this file. */
data class PendingNote(
    val operation: String, val text: String, val device: String, val origin: String, val generation: Long,
    val inbox: String? = null, val instance: String? = null, val maySend: Boolean = false,
    val receipt: NoteReceipt? = null,
) {
    fun request(): JSONObject = JSONObject().put("protocol", 1).put("action", "save").put("operation_id", operation)
        .put("inbox_id", requireNotNull(inbox)).put("instance_id", requireNotNull(instance)).put("text", text).put("device", device)
    fun matches(r: NoteReceipt) = r.operation == operation && r.inbox == inbox && r.digest == NoteProtocol.digest(requireNotNull(inbox), text, device)
    fun json(): JSONObject = JSONObject().put("operation", operation).put("text", text).put("device", device).put("origin", origin).put("generation", generation)
        .put("inbox", inbox ?: JSONObject.NULL).put("instance", instance ?: JSONObject.NULL).put("maySend", maySend).put("receipt", receipt?.json() ?: JSONObject.NULL)
}
data class NoteRecord(val draft: String = "", val generation: Long = 0, val pending: PendingNote? = null, val accepted: NoteReceipt? = null) {
    fun encode(): String = JSONObject().put("schema", 1).put("draft", draft).put("generation", generation)
        .put("pending", pending?.json() ?: JSONObject.NULL).put("accepted", accepted?.json() ?: JSONObject.NULL).toString()
    companion object {
        fun decode(raw: String): NoteRecord {
            val j = JSONObject(raw)
            require(j.getInt("schema") == 1)
            val p = if (j.isNull("pending")) null else j.getJSONObject("pending").let {
                PendingNote(NoteProtocol.id(it.getString("operation")), it.getString("text").also { text -> require(NoteProtocol.text(text) == text) },
                    NoteProtocol.device(it.getString("device")), it.getString("origin"), it.getLong("generation"),
                    if (it.isNull("inbox")) null else NoteProtocol.id(it.getString("inbox")),
                    if (it.isNull("instance")) null else NoteProtocol.id(it.getString("instance")), it.getBoolean("maySend"),
                    if (it.isNull("receipt")) null else NoteProtocol.receipt(it.getJSONObject("receipt")))
            }
            require(p == null || ((p.inbox == null) == (p.instance == null) && (!p.maySend || p.inbox != null)))
            require(p?.receipt == null || p.matches(p.receipt))
            return NoteRecord(j.getString("draft"), j.getLong("generation"), p, if (j.isNull("accepted")) null else NoteProtocol.receipt(j.getJSONObject("accepted")))
        }
    }
}
interface NoteStorage {
    fun read(): NoteRecord
    /** Return only after durable storage; throw on failure. */
    fun write(record: NoteRecord)
}
class NoteFile(context: Context) : NoteStorage {
    private val file = AtomicFile(File(context.noBackupFilesDir, "quick-capture-note.json"))
    override fun read(): NoteRecord = try { NoteRecord.decode(file.readFully().toString(Charsets.UTF_8)) }
        catch (e: java.io.FileNotFoundException) { if (file.baseFile.exists()) throw e else NoteRecord() }
    override fun write(record: NoteRecord) {
        val out = file.startWrite()
        try {
            out.write(record.encode().toByteArray(Charsets.UTF_8))
            // AtomicFile.finishWrite has no success return. Check fsync ourselves before rename.
            out.fd.sync()
            file.finishWrite(out)
            check(file.readFully().toString(Charsets.UTF_8) == record.encode())
        } catch (e: Exception) { file.failWrite(out); throw e }
    }
}
