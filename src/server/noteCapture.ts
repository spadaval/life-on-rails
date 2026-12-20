import { randomUUID } from "node:crypto";
import { ZodError } from "zod";
import type { Sql, Tx } from "../db/client.js";
import { selectedPageWriter } from "./memory/client.js";
import { updatePageInTransaction } from "./memory/pages.js";
import { throwPageWriteError } from "./memory/pageWriteError.js";
import { Refused } from "./errors.js";
import { NoteRequest, NoteRefusal, noteDigest, noteError, noteJson, type NoteReceipt } from "./noteProtocol.js";

// One serving process, including jobs-off servers. Never persisted or derived from settings.
const instanceId = randomUUID();
type ReceiptRow = Omit<NoteReceipt, "accepted_at"> & { accepted_at: Date };
const receiptView = (row: ReceiptRow): NoteReceipt => ({ ...row, accepted_at: row.accepted_at.toISOString() });
async function receipt(tx: Tx, operation: string): Promise<NoteReceipt | null> {
  const [row] = await tx<ReceiptRow[]>`SELECT operation_id, inbox_id, request_digest, accepted_version, accepted_at
    FROM note_receipt WHERE operation_id = ${operation}`;
  return row ? receiptView(row) : null;
}

/** Validate direct callers too; the HTTP boundary below translates errors without exposing contents. */
export async function captureNote(db: Sql, body: unknown) {
  const d = NoteRequest.parse(body);
  if (d.action === "check") {
    // A read-only snapshot, even when the inbox no longer exists. Never opens a page writer.
    return db.begin("isolation level repeatable read read only", async tx => {
      const prior = await receipt(tx, d.operation_id);
      const [page] = await tx<{ id: string }[]>`SELECT id FROM page WHERE slug = 'inbox'`;
      return { protocol: 1 as const, operation_id: d.operation_id, inbox_id: page?.id ?? null,
        instance_id: instanceId, receipt: prior };
    });
  }
  const digest = noteDigest(d);
  return db.begin(async tx => {
    // Transaction-scoped and shared across pools/processes; a collision only serializes unrelated IDs.
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${d.operation_id}, 0))`;
    const prior = await receipt(tx, d.operation_id);
    if (prior) {
      if (prior.request_digest !== digest) throw new NoteRefusal("operation-conflict");
      return { protocol: 1 as const, receipt: prior };
    }
    if (d.instance_id !== instanceId) throw new NoteRefusal("instance-changed");
    if (await selectedPageWriter(db, "inbox", tx)) throw new NoteRefusal("writer-unavailable");
    const [page] = await tx<{ id: string }[]>`SELECT id FROM page WHERE slug = 'inbox' FOR UPDATE`;
    if (page?.id !== d.inbox_id) throw new NoteRefusal("inbox-changed");
    // The receipt has its own identity. Do not pass it to the selected-writer operation API.
    const result = await updatePageInTransaction(tx, { slug: "inbox", append: d.text, via: "ui", sourceRef: d.device });
    const [row] = await tx<ReceiptRow[]>`INSERT INTO note_receipt
      (operation_id, inbox_id, request_digest, accepted_version)
      VALUES (${d.operation_id}, ${d.inbox_id}, ${digest}, ${result.page.head_version})
      RETURNING operation_id, inbox_id, request_digest, accepted_version, accepted_at`;
    return { protocol: 1 as const, receipt: receiptView(row!) };
  }).catch((err: unknown) => {
    try { throwPageWriteError(err); } catch (translated) {
      if (translated instanceof Refused) throw new NoteRefusal("writer-unavailable");
      throw translated;
    }
  });
}

/** Called only under the existing listener's device access gate. */
export async function handleNoteRequest(request: Request, db: Sql): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname !== "/device/notes/v1") return noteError("no-such-endpoint");
  if (request.method !== "POST") return noteError("method-not-allowed");
  if (!request.headers.get("content-type")?.includes("application/json") ||
      request.headers.get("sec-fetch-site") === "cross-site") return noteError("forbidden");
  if (url.search) return noteError("bad-input");
  try {
    return noteJson(200, await captureNote(db, await request.json()));
  } catch (err) {
    if (err instanceof NoteRefusal) return noteError(err.code);
    if (err instanceof ZodError || err instanceof SyntaxError) return noteError("bad-input");
    // Deliberately do not log the driver error: it can contain the submitted text.
    return noteError("server-error");
  }
}
