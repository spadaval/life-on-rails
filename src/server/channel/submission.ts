// A message from the app or the dashboard to the assistant. The client keeps one id for
// as long as the message is unsent, and T3 accepts one command id once, so sending the
// same message again is always safe: it finishes the first attempt instead of adding one.
import type { Sql, Tx } from "../../db/client.js";
import { submissionRequestSchema, type AssistantSubmission, type SubmissionResult } from "../../shared/assistantSubmission.js";
import { wrapInbound } from "../../shared/channel.js";
import { clockNow } from "../clock.js";
import { env } from "../env.js";
import { NotFound } from "../errors.js";
import { errorMessage, log } from "../log.js";
import { recordObservation, stableId } from "../observations.js";
import { inboxReplyRef, sentSinceHisLast, stamp } from "./channel.js";
import { localNative, nativeCommand } from "./t3-native.js";

/** What T3 was first sent. A retry must repeat it byte for byte, whatever has changed since. */
interface Attempt { submission: AssistantSubmission; at: string; command: string }
/** Hands T3 a command. T3 treats a repeated `commandId` as the first one. */
export type Dispatch = (command: string) => Promise<unknown>;

const attemptName = (id: string) => `assistant_send:${id}`;
const observationId = (id: string) => stableId("assistant-submission-v1", id);
const same = (a: AssistantSubmission, b: AssistantSubmission) => a.origin === b.origin && a.text === b.text &&
  (a.origin === "dashboard" ? a.about === (b as typeof a).about : a.reply_to === (b as typeof a).reply_to);

/** The recorded message, once T3 has it. */
async function recorded(tx: Tx, s: AssistantSubmission): Promise<SubmissionResult | null> {
  const id = observationId(s.id);
  const [o] = await tx<{ device: string; payload: { text?: string; about?: string | null; reply_to?: string | null } }[]>`
    SELECT device, payload FROM observation WHERE id = ${id}`;
  if (!o) return null;
  const before = { id: s.id, origin: o.device, text: o.payload.text, about: o.payload.about ?? null, reply_to: o.payload.reply_to ?? null } as unknown as AssistantSubmission;
  return same(s, before) ? { version: 1, submission_id: s.id, outcome: "accepted", observation_id: id }
    : { version: 1, submission_id: s.id, outcome: "conflict" };
}

/** T3 on this machine, or null when it is not set up or not running. */
function localT3(): Dispatch | null {
  const { LOR_CHANNEL_T3_NATIVE_BASE_DIR: base, LOR_CHANNEL_T3_NATIVE_URL: url, LOR_CHANNEL_THREAD: thread, LOR_T3_BIN: bin } = env;
  if (!base || !url || !thread) return null;
  try {
    localNative(base, url, thread, bin);
    // A retry goes to the thread it was first sent to, even if another one is configured now.
    return async (command) => localNative(base, url, (JSON.parse(command) as { threadId: string }).threadId, bin).queue(command);
  } catch (err) {
    log("warn", "assistant: T3 is unavailable", { err: errorMessage(err) });
    return null;
  }
}

export async function submitAssistant(db: Sql, input: unknown, dispatch: Dispatch | null = localT3()): Promise<SubmissionResult> {
  const s = submissionRequestSchema.parse(input).submission;
  const result = { version: 1 as const, submission_id: s.id };
  const refused = (code: "assistant-unavailable" | "quote-missing") => ({ ...result, outcome: "refused" as const, phase: "preflight" as const, code });
  try {
    // Saved before the send, so a retry after a crash repeats the same command.
    const prepared = await db.begin(async (tx): Promise<{ attempt: Attempt } | { done: SubmissionResult }> => {
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${attemptName(s.id)}, 0))`;
      const done = await recorded(tx, s);
      if (done) return { done };
      const [row] = await tx<{ token: string }[]>`SELECT token FROM sync_cursor WHERE name = ${attemptName(s.id)}`;
      if (row) {
        const attempt = JSON.parse(row.token) as Attempt;
        return same(s, attempt.submission) ? { attempt } : { done: { ...result, outcome: "conflict" } };
      }
      if (!dispatch) return { done: refused("assistant-unavailable") };
      let replyTo = null;
      if (s.origin === "app" && s.reply_to) {
        try { replyTo = await inboxReplyRef(tx, s.reply_to); }
        catch (err) { if (err instanceof NotFound) return { done: refused("quote-missing") }; throw err; }
      }
      const at = clockNow();
      const text = wrapInbound({ at: stamp(at), via: s.origin === "app" ? "the app" : "the dashboard", text: s.text,
        about: s.origin === "dashboard" ? s.about : null, replyTo, sent: await sentSinceHisLast(tx) });
      const command = JSON.stringify(nativeCommand(`lor-assistant:${s.id}`, stableId("assistant-send-message", s.id), env.LOR_CHANNEL_THREAD, text));
      const attempt: Attempt = { submission: s, at: at.toISOString(), command };
      await tx`INSERT INTO sync_cursor (name, token, updated_at) VALUES (${attemptName(s.id)}, ${JSON.stringify(attempt)}, now())`;
      return { attempt };
    });
    if ("done" in prepared) return prepared.done;
    if (!dispatch) return { ...result, outcome: "uncertain" };
    const { attempt } = prepared;
    await dispatch(attempt.command);
    return await db.begin(async (tx) => {
      const at = new Date(attempt.at);
      // Two retries at once both get T3's one acceptance; the second insert does nothing.
      await recordObservation(tx, { id: observationId(s.id), tStart: at, tEnd: at, source: "channel", device: s.origin, title: "Message from Sumeet",
        payload: { kind: "channel", direction: "in", type: "text", text: s.text, submission_id: s.id,
          about: s.origin === "dashboard" ? s.about : null, reply_to: s.origin === "app" ? s.reply_to : null } });
      await tx`DELETE FROM sync_cursor WHERE name = ${attemptName(s.id)}`;
      return (await recorded(tx, s))!;
    });
  } catch (err) {
    log("warn", "assistant: a send is unconfirmed", { id: s.id, err: err instanceof Error ? err.name : "unknown" });
    return { ...result, outcome: "uncertain" };
  }
}
