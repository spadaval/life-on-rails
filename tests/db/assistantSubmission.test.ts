import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sql } from "../../src/db/client.js";
import { handleAssistantRequest } from "../../src/server/assistantHttp.js";
import { postInbox, readInbox } from "../../src/server/channel/channel.js";
import { submitAssistant, type Dispatch } from "../../src/server/channel/submission.js";
import { env } from "../../src/server/env.js";
import type { SubmissionRequest } from "../../src/shared/assistantSubmission.js";
import { nativeFixture } from "../fixtures/t3-native.js";
import { dbDescribe } from "./helpers.js";

const original = { ...env };
const request = (origin: "app" | "dashboard" = "app"): SubmissionRequest => ({ version: 1, action: "submission-submit",
  submission: origin === "app" ? { id: randomUUID(), origin, text: "Fictional paper moon question", reply_to: null }
    : { id: randomUUID(), origin, text: "Fictional paper moon question", about: "Today, 2026-12-22" } });
const messages = () => sql`SELECT * FROM observation WHERE device IN ('app', 'dashboard') AND payload->>'direction' = 'in'`;
const attempts = () => sql`SELECT name FROM sync_cursor WHERE name LIKE 'assistant_send:%'`;
/** T3 as far as LoR can see: one message per command id, however often it is sent. */
function t3() {
  const sent: string[] = [];
  const accepted = new Map<string, { text: string; threadId: string }>();
  const dispatch: Dispatch = async (command) => {
    sent.push(command);
    const c = JSON.parse(command);
    if (!accepted.has(c.commandId)) accepted.set(c.commandId, c);
  };
  return { sent, accepted, dispatch };
}

dbDescribe("a message to the assistant", () => {
  beforeEach(() => { env.LOR_CHANNEL_THREAD = "fictional-thread"; });
  afterEach(() => { Object.assign(env, original); vi.restoreAllMocks(); });

  it.each(["app", "dashboard"] as const)("from the %s arrives once and is recorded once, however often it is sent", async (origin) => {
    const t = t3(); const r = request(origin);
    const first = await submitAssistant(sql, r, t.dispatch);
    expect(first).toMatchObject({ outcome: "accepted", submission_id: r.submission.id });
    expect(await submitAssistant(sql, r, t.dispatch)).toEqual(first);
    expect(t.sent).toHaveLength(1);
    expect(await messages()).toHaveLength(1);
    expect(await attempts()).toHaveLength(0);
    expect((await readInbox(sql)).messages.at(-1)).toMatchObject({ direction: "in", text: r.submission.text });
  });

  it("repeats the same command when the reply was lost, even after the thread, quote and time moved on", async () => {
    const t = t3(); const r = request();
    const quoted = await postInbox(sql, { text: "Fictional question\nChoose a moon.", thread: "fictional-agent" });
    if (r.submission.origin === "app") r.submission.reply_to = quoted.id;
    const lost: Dispatch = async (command) => { await t.dispatch(command); throw new Error("reply lost"); };
    expect(await submitAssistant(sql, r, lost)).toEqual({ version: 1, submission_id: r.submission.id, outcome: "uncertain" });
    expect(await messages()).toHaveLength(0);
    env.LOR_CHANNEL_THREAD = "fictional-other-thread";
    await sql`DELETE FROM observation WHERE id = ${quoted.id}`;
    expect(await submitAssistant(sql, r, t.dispatch)).toMatchObject({ outcome: "accepted" });
    expect(t.sent[1]).toBe(t.sent[0]);
    expect(t.accepted.size).toBe(1);
    const [c] = t.accepted.values();
    expect(c).toMatchObject({ threadId: "fictional-thread" });
    expect(c!.text).toContain("From Sumeet via the app");
    expect(c!.text).toContain("> Fictional question\n> Choose a moon.");
    expect(await messages()).toHaveLength(1);
  });

  it("sends a message that never reached T3 when Send is pressed again", async () => {
    const t = t3(); const r = request();
    expect(await submitAssistant(sql, r, async () => { throw new Error("T3 is down"); })).toMatchObject({ outcome: "uncertain" });
    expect(await submitAssistant(sql, r, null)).toMatchObject({ outcome: "uncertain" });
    expect(await submitAssistant(sql, r, t.dispatch)).toMatchObject({ outcome: "accepted" });
    expect(t.accepted.size).toBe(1);
  });

  it("survives two retries at once", async () => {
    const t = t3(); const r = request();
    const results = await Promise.all([1, 2, 3].map(() => submitAssistant(sql, r, t.dispatch)));
    expect(results.map((x) => x.outcome)).toEqual(["accepted", "accepted", "accepted"]);
    expect(t.accepted.size).toBe(1);
    expect(await messages()).toHaveLength(1);
    expect(await attempts()).toHaveLength(0);
  });

  it("repeats the command when only the recording failed", async () => {
    const t = t3(); const r = request();
    await sql.unsafe(`CREATE FUNCTION fail_message() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic'; END $$;
      CREATE TRIGGER fail_message BEFORE INSERT ON observation FOR EACH ROW WHEN (NEW.device = 'app') EXECUTE FUNCTION fail_message()`);
    try { expect(await submitAssistant(sql, r, t.dispatch)).toMatchObject({ outcome: "uncertain" }); }
    finally { await sql.unsafe("DROP FUNCTION fail_message() CASCADE"); }
    expect(await submitAssistant(sql, r, t.dispatch)).toMatchObject({ outcome: "accepted" });
    expect(t.accepted.size).toBe(1);
    expect(await messages()).toHaveLength(1);
  });

  it("treats the same words under a new id as a new message, and other words under an old id as a conflict", async () => {
    const t = t3(); const r = request();
    const other = { ...r, submission: { ...r.submission, text: "Fictional other question" } };
    await submitAssistant(sql, r, async () => { throw new Error("reply lost"); });
    expect(await submitAssistant(sql, other, t.dispatch)).toMatchObject({ outcome: "conflict" });
    await submitAssistant(sql, r, t.dispatch);
    expect(await submitAssistant(sql, other, t.dispatch)).toMatchObject({ outcome: "conflict" });
    await submitAssistant(sql, { ...r, submission: { ...r.submission, id: randomUUID() } }, t.dispatch);
    expect(await messages()).toHaveLength(2);
  });

  it("refuses before saving anything when T3 or the quoted message is not there", async () => {
    const r = request();
    expect(await submitAssistant(sql, r)).toMatchObject({ outcome: "refused", code: "assistant-unavailable" });
    if (r.submission.origin === "app") r.submission.reply_to = randomUUID();
    expect(await submitAssistant(sql, r, t3().dispatch)).toMatchObject({ outcome: "refused", code: "quote-missing" });
    expect(await attempts()).toHaveLength(0);
  });

  it("logs no message text when a send fails", async () => {
    const lines = vi.spyOn(console, "log").mockImplementation(() => {}), errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = request();
    await submitAssistant(sql, r, async () => { throw new Error(r.submission.text); });
    expect(JSON.stringify([lines.mock.calls, errors.mock.calls])).not.toContain(r.submission.text);
  });

  it("goes through the real T3 connection, and a dropped socket is safe to retry over HTTP after the thread setting changed", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "lor-assistant-send-"));
    const fixture = await nativeFixture(dir);
    try {
      env.LOR_CHANNEL_T3_NATIVE_BASE_DIR = dir;
      env.LOR_CHANNEL_T3_NATIVE_URL = fixture.endpoint;
      env.LOR_T3_BIN = fixture.bin;
      const r = request();
      const post = () => handleAssistantRequest(new Request("http://lor.example/device/assistant", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(r) }), sql);
      fixture.state.drop = true;
      const lost = await post();
      expect([lost.status, await lost.json()]).toEqual([202, { version: 1, submission_id: r.submission.id, outcome: "uncertain" }]);
      fixture.state.drop = false;
      env.LOR_CHANNEL_THREAD = "fictional-other-thread";
      const again = await post();
      expect([again.status, (await again.json()).outcome]).toEqual([200, "accepted"]);
      expect(fixture.state.calls).toHaveLength(2);
      expect(fixture.state.calls[1]).toEqual(fixture.state.calls[0]);
      expect(fixture.state.accepted).toBe(1);
      expect(await messages()).toHaveLength(1);
    } finally {
      await fixture.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps dashboard context and the removed check action off the app endpoint", async () => {
    for (const body of [request("dashboard"), { ...request(), action: "submission-check" }]) {
      const res = await handleAssistantRequest(new Request("http://lor.example/device/assistant", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), sql, t3().dispatch);
      expect(res.status).toBe(400);
    }
    expect(await messages()).toHaveLength(0);
  });
});
