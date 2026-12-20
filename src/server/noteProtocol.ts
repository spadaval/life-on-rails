import { createHash } from "node:crypto";
import { z } from "zod";

// Never normalize a frozen request at acceptance. Both ends hash these exact strings.
const uuid = z.string().uuid().refine(s => s === s.toLowerCase());
const text = z.string().refine(s =>
  s.length >= 1 && s.length <= 8000 && s === s.trim() &&
  !s.includes("\0") && !/[\uD800-\uDFFF]/u.test(s));
export const NoteRequest = z.discriminatedUnion("action", [
  z.strictObject({ protocol: z.literal(1), action: z.literal("check"), operation_id: uuid }),
  z.strictObject({ protocol: z.literal(1), action: z.literal("save"), operation_id: uuid,
    inbox_id: uuid, instance_id: uuid, text, device: z.string().regex(/^[a-z0-9-]{1,64}$/) }),
]);
export type NoteSave = Extract<z.infer<typeof NoteRequest>, { action: "save" }>;
export interface NoteReceipt {
  operation_id: string;
  inbox_id: string;
  request_digest: string;
  accepted_version: number;
  accepted_at: string;
}

/** SHA-256 over five length-prefixed UTF-8 fields; operation and instance are compared separately. */
export function noteDigest(input: Pick<NoteSave, "inbox_id" | "text" | "device">): string {
  const hash = createHash("sha256");
  for (const field of ["1", "note", input.inbox_id, input.text, input.device]) {
    const bytes = Buffer.from(field, "utf8"), length = Buffer.alloc(4);
    length.writeUInt32BE(bytes.length);
    hash.update(length).update(bytes);
  }
  return hash.digest("hex");
}

export const noteErrors = {
  "no-such-endpoint": [404, "This Note endpoint is unavailable."],
  "method-not-allowed": [405, "Use POST for this Note endpoint."],
  forbidden: [403, "Use the LoR app to make this change."],
  "bad-input": [400, "The Note request is invalid. Keep the submitted Note."],
  "operation-conflict": [409, "This operation was accepted with a different request. Keep the submitted Note."],
  "instance-changed": [409, "The server restarted. Review the inbox before retrying this Note."],
  "inbox-changed": [409, "The inbox is missing or changed. Keep the submitted Note."],
  "writer-unavailable": [409, "The inbox cannot accept this Note. Keep the submitted Note."],
  "server-error": [500, "The Note result is unavailable. Keep the submitted Note and check again."],
} as const;
export class NoteRefusal extends Error {
  constructor(public code: keyof typeof noteErrors) { super(code); }
}
export const noteJson = (status: number, body: unknown) => Response.json(body, {
  status, headers: { "Cache-Control": "no-store" },
});
export function noteError(code: keyof typeof noteErrors): Response {
  const [status, message] = noteErrors[code];
  return noteJson(status, { error: { code, message } });
}
