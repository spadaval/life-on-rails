// The existing device access gate owns authentication. This module is also the
// HTTP boundary exercised by isolated tests without loading a compiled router.
import { z, ZodError } from "zod";
import type { Sql } from "../db/client.js";
import { appSubmissionRequestSchema } from "../shared/assistantSubmission.js";
import { markInboxRead, readInbox, replyInbox } from "./channel/channel.js";
import { submitAssistant, type SubmissionHandoff } from "./channel/submission.js";
import { BadInput, NotFound, Refused } from "./errors.js";
import { decideWork, workList } from "./work.js";

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const badInput = () => json(400, { error: { code: "bad-input", message: "Invalid assistant request." } });

export async function handleAssistantRequest(request: Request, db: Sql, handoff?: SubmissionHandoff): Promise<Response> {
  if (request.method === "GET") {
    const [work, inbox] = await Promise.all([workList(db), readInbox(db)]);
    return json(200, { work, ...inbox });
  }
  if (request.method !== "POST" || !request.headers.get("content-type")?.includes("application/json") ||
      request.headers.get("sec-fetch-site") === "cross-site") {
    return json(403, { error: { message: "Use the LoR app to make this change." } });
  }
  let body;
  try { body = await request.json(); } catch { return badInput(); }
  if (body?.action === "submission-submit" || body?.action === "submission-check") {
    const parsed = appSubmissionRequestSchema.safeParse(body);
    if (!parsed.success) return badInput();
    const result = await submitAssistant(db, parsed.data, handoff);
    return json(result.outcome === "accepted" ? 200 : result.outcome === "uncertain" ? 202 : 409, result);
  }
  try {
    if (body?.action === "send") {
      const d = z.object({ text: z.string().trim().min(1).max(16000), reply_to: z.string().uuid().nullish() }).parse(body);
      await replyInbox(db, d.text, d.reply_to ?? undefined);
    } else if (body?.action === "read") {
      await markInboxRead(db, z.string().uuid().parse(body.id));
    } else await decideWork(db, body);
    return json(200, { ok: true });
  } catch (error) {
    if (error instanceof BadInput || error instanceof ZodError || error instanceof SyntaxError) return badInput();
    if (error instanceof NotFound) return json(404, { error: { code: "not-found", message: error.message } });
    if (error instanceof Refused) return json(409, { error: { code: error.code, message: error.message } });
    return json(500, { error: { code: "server-error", message: "Assistant request failed." } });
  }
}
