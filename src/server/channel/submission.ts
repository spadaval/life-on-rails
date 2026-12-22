import { createHash } from "node:crypto";
import { isAbsolute } from "node:path";
import { z } from "zod";
import type { Sql, Tx } from "../../db/client.js";
import { submissionIdSchema, submissionRequestSchema, type AssistantSubmission, type SubmissionResult } from "../../shared/assistantSubmission.js";
import { wrapInbound } from "../../shared/channel.js";
import { clockNow } from "../clock.js";
import { env } from "../env.js";
import { NotFound } from "../errors.js";
import { recordObservation, stableId } from "../observations.js";
import { handoffToAssistant, inboxReplyRef, sentSinceHisLast, stamp, type AssistantDestination } from "./channel.js";

const prefix = "assistant_submission:v1:";
const digestSchema = z.string().regex(/^[0-9a-f]{64}$/);
const destinationSchema = z.object({
  thread: z.string().min(1).max(512).refine(v => v === v.trim() && !/[\x00-\x1f\x7f]/.test(v)),
  executable: z.string().min(1).max(4096).refine(v => isAbsolute(v) && !/[\x00-\x1f\x7f]/.test(v)),
}).strict();
const evidence = { version: z.literal(1), submission_id: submissionIdSchema, request_digest: digestSchema,
  destination: destinationSchema, at: z.string().datetime() };
const evidenceSchema = z.discriminatedUnion("state", [
  z.object({ ...evidence, state: z.literal("held") }).strict(),
  z.object({ ...evidence, state: z.literal("accepted"), observation_id: submissionIdSchema }).strict(),
]);
type Evidence = z.infer<typeof evidenceSchema>;
type Held = Extract<Evidence, { state: "held" }>;
export type SubmissionHandoff = (text: string, destination: AssistantDestination) => Promise<void>;

/** Client identity excludes current settings, quote contents, clock and action. */
function fingerprint(s: AssistantSubmission): string {
  return createHash("sha256").update(JSON.stringify([1, s.id, s.origin, s.text,
    s.origin === "dashboard" ? s.about : s.reply_to])).digest("hex");
}
const nameOf = (id: string) => `${prefix}${id}`;
const observationId = (id: string) => stableId("assistant-submission-v1", id);
const outcome = (id: string, value: "uncertain" | "conflict"): SubmissionResult => ({ version: 1, submission_id: id, outcome: value });
const refused = (id: string, code: "assistant-unavailable" | "quote-missing"): SubmissionResult =>
  ({ version: 1, submission_id: id, outcome: "refused", phase: "preflight", code });

/** A malformed existing row still holds the ID. Never repair it by sending. */
async function prior(tx: Tx, s: AssistantSubmission): Promise<SubmissionResult | null> {
  const [row] = await tx<{ token: string | null }[]>`SELECT token FROM sync_cursor WHERE name = ${nameOf(s.id)}`;
  if (!row) {
    // An older or partial restore may have kept only the inbox row. It
    // cannot prove acceptance on its own, but it rules out a fresh attempt.
    const [message] = await tx`SELECT id FROM observation WHERE id = ${observationId(s.id)}`;
    return message ? outcome(s.id, "uncertain") : null;
  }
  let parsed;
  try { parsed = evidenceSchema.safeParse(JSON.parse(row.token ?? "")); } catch { return outcome(s.id, "uncertain"); }
  if (!parsed.success || parsed.data.submission_id !== s.id) return outcome(s.id, "uncertain");
  const e = parsed.data;
  if (e.request_digest !== fingerprint(s)) return outcome(s.id, "conflict");
  if (e.state !== "accepted" || e.observation_id !== observationId(s.id)) return outcome(s.id, "uncertain");
  const [o] = await tx<{ t_start: Date; t_end: Date | null; device: string; source: string; title: string | null; payload: Record<string, unknown> }[]>`
    SELECT t_start, t_end, device, source, title, payload FROM observation WHERE id = ${e.observation_id}`;
  const p = o?.payload;
  if (!o || o.t_start.toISOString() !== e.at || o.t_end?.toISOString() !== e.at || o.device !== s.origin ||
      o.source !== "channel" || o.title !== "Message from Sumeet" || p?.kind !== "channel" || p.direction !== "in" ||
      p.type !== "text" || p.text !== s.text || p.about !== (s.origin === "dashboard" ? s.about : null) ||
      p.reply_to !== (s.origin === "app" ? s.reply_to : null) || p.submission_id !== s.id || p.submission_version !== 1) {
    return outcome(s.id, "uncertain");
  }
  return { version: 1, submission_id: s.id, outcome: "accepted", observation_id: e.observation_id };
}

/** Only a positively acknowledged commit of a new hold grants one dispatch.
 * No timeout, old hold, check, database error or receiver error grants another.
 */
export async function submitAssistant(db: Sql, input: unknown, handoff: SubmissionHandoff = handoffToAssistant): Promise<SubmissionResult> {
  const request = submissionRequestSchema.parse(input);
  const s = request.submission;
  try {
    if (request.action === "submission-check") {
      return await db.begin("isolation level repeatable read read only", async tx => (await prior(tx, s)) ?? outcome(s.id, "uncertain"));
    }
    const prepared = await db.begin(async tx => {
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${nameOf(s.id)}, 0))`;
      const existing = await prior(tx, s);
      if (existing) return { result: existing };
      const destination = destinationSchema.safeParse({ thread: env.LOR_CHANNEL_THREAD, executable: env.LOR_T3_BIN });
      if (!destination.success) return { result: refused(s.id, "assistant-unavailable") };
      let replyTo = null;
      if (s.origin === "app" && s.reply_to) {
        try { replyTo = await inboxReplyRef(tx, s.reply_to); }
        catch (error) { if (error instanceof NotFound) return { result: refused(s.id, "quote-missing") }; throw error; }
      }
      const at = clockNow();
      const wrapped = wrapInbound({ at: stamp(at), via: s.origin === "app" ? "the app" : "the dashboard", text: s.text,
        about: s.origin === "dashboard" ? s.about : null, replyTo, sent: await sentSinceHisLast(tx) });
      const hold: Held = { version: 1, submission_id: s.id, request_digest: fingerprint(s), destination: destination.data,
        at: at.toISOString(), state: "held" };
      const token = JSON.stringify(hold);
      await tx`INSERT INTO sync_cursor (name, token, updated_at) VALUES (${nameOf(s.id)}, ${token}, now())`;
      // A successful statement can still have skipped or changed the write.
      const [stored] = await tx`SELECT token FROM sync_cursor WHERE name = ${nameOf(s.id)}`;
      if (stored?.token !== token) throw new Error("assistant hold was not stored");
      return { hold, token, wrapped };
    });
    if (prepared.result) return prepared.result;
    const { hold, token, wrapped } = prepared;
    // Never use the mutable t3Handoff closure here. The winner owns this exact
    // destination, including while the callback awaits the installed command.
    await handoff(wrapped, { ...hold.destination });
    return await db.begin(async tx => {
      const [saved] = await tx<{ token: string | null }[]>`SELECT token FROM sync_cursor WHERE name = ${nameOf(s.id)} FOR UPDATE`;
      if (saved?.token !== token) return outcome(s.id, "uncertain");
      const id = observationId(s.id);
      const recorded = await recordObservation(tx, { id, tStart: new Date(hold.at), tEnd: new Date(hold.at),
        source: "channel", device: s.origin, title: "Message from Sumeet", payload: {
          kind: "channel", direction: "in", type: "text", text: s.text,
          about: s.origin === "dashboard" ? s.about : null, reply_to: s.origin === "app" ? s.reply_to : null,
          submission_id: s.id, submission_version: 1,
        } });
      if (!recorded.inserted) throw new Error("submission observation already exists");
      const receipt: Evidence = { ...hold, state: "accepted", observation_id: id };
      const value = JSON.stringify(receipt);
      const [updated] = await tx`UPDATE sync_cursor SET token = ${value}, updated_at = now()
        WHERE name = ${nameOf(s.id)} AND token = ${token} RETURNING token`;
      // Require the same evidence a later check will see. Roll the entire
      // observation transaction back if either record is missing or changed.
      const result = await prior(tx, s);
      if (updated?.token !== value || result?.outcome !== "accepted") throw new Error("assistant receipt was not stored");
      return result;
    });
  } catch {
    // SQL and CLI errors can contain the text and destination. Neither belongs
    // in response metadata or logs. An ambiguous commit also stays uncertain.
    return outcome(s.id, "uncertain");
  }
}
