import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { connect, sql } from "../../src/db/client.js";
import { submitAssistant, type SubmissionHandoff } from "../../src/server/channel/submission.js";
import { markInboxRead, postInbox, readInbox } from "../../src/server/channel/channel.js";
import { env } from "../../src/server/env.js";
import { stableId } from "../../src/server/observations.js";
import type { SubmissionRequest } from "../../src/shared/assistantSubmission.js";
import { dbDescribe } from "./helpers.js";

const original = { ...env };
const request = (origin: "app" | "dashboard" = "app"): SubmissionRequest => ({ version: 1, action: "submission-submit",
  submission: origin === "app" ? { id: randomUUID(), origin, text: "Fictional paper moon question", reply_to: null }
    : { id: randomUUID(), origin, text: "Fictional paper moon question", about: "Today, 2026-12-22" } });
const check = (r: SubmissionRequest): SubmissionRequest => ({ ...r, action: "submission-check" });
const key = (r: SubmissionRequest) => `assistant_submission:v1:${r.submission.id}`;
const saved = async (r: SubmissionRequest) => (await sql<{ token: string }[]>`SELECT token FROM sync_cursor WHERE name = ${key(r)}`)[0]?.token;
const messages = () => sql`SELECT * FROM observation WHERE device IN ('app', 'dashboard') AND payload->>'direction' = 'in'`;
function gate() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => { release = resolve; });
  return { promise, release };
}
const forbidden = vi.fn<SubmissionHandoff>(async () => { throw new Error("a check or replay dispatched"); });

dbDescribe("assistant submission durable SQL evidence", () => {
  beforeEach(() => { forbidden.mockClear(); env.LOR_CHANNEL_THREAD = "fictional-original-thread"; env.LOR_T3_BIN = "/fictional/recording-command"; });
  afterEach(() => { Object.assign(env, original); expect(forbidden).not.toHaveBeenCalled(); });

  it("races independent clients, checks a committed hold during blocked handoff, and records once", async () => {
    const first = connect(process.env.LOR_TEST_DATABASE_URL!, 1);
    const second = connect(process.env.LOR_TEST_DATABASE_URL!, 1);
    const entered = gate(), finish = gate();
    const r = request("dashboard");
    let calls = 0;
    const pending = submitAssistant(first, r, async (_text, destination) => {
      calls++;
      expect(destination).toEqual({ thread: "fictional-original-thread", executable: "/fictional/recording-command" });
      entered.release(); await finish.promise;
    });
    try {
      await entered.promise;
      expect(JSON.parse((await saved(r))!).state).toBe("held");
      expect(await submitAssistant(second, check(r), forbidden)).toMatchObject({ outcome: "uncertain" });
      expect(await submitAssistant(second, r, forbidden)).toMatchObject({ outcome: "uncertain" });
      expect(await messages()).toHaveLength(0);
      env.LOR_CHANNEL_THREAD = "fictional-changed-thread";
    } finally { finish.release(); }
    const accepted = await pending;
    expect(accepted).toMatchObject({ outcome: "accepted" });
    expect(await submitAssistant(second, r, forbidden)).toEqual(accepted);
    expect(await submitAssistant(second, check(r), forbidden)).toEqual(accepted);
    expect(await messages()).toHaveLength(1);
    expect(calls).toBe(1);
    expect((await saved(r))!).not.toContain(r.submission.text);
    await Promise.all([first.end(), second.end()]);
  });

  it("races conflicting first requests and allows a deliberate identical send under a new ID", async () => {
    const r = request(); let calls = 0;
    const handoff: SubmissionHandoff = async () => { calls++; };
    const changed = { ...r, submission: { ...r.submission, text: "Fictional changed question" } };
    const results = await Promise.all([submitAssistant(sql, r, handoff), submitAssistant(sql, changed, handoff)]);
    expect(results.map(r => r.outcome).sort()).toEqual(["accepted", "conflict"]);
    expect(calls).toBe(1);
    await submitAssistant(sql, { ...r, submission: { ...r.submission, id: randomUUID() } }, handoff);
    expect(calls).toBe(2);
    expect(await messages()).toHaveLength(2);
  });

  it("separates operation-bound preflight refusal from held conflict and uncertainty", async () => {
    const r = request(); env.LOR_CHANNEL_THREAD = "";
    expect(await submitAssistant(sql, r, forbidden)).toEqual({ version: 1, submission_id: r.submission.id,
      outcome: "refused", phase: "preflight", code: "assistant-unavailable" });
    expect(await saved(r)).toBeUndefined();
    env.LOR_CHANNEL_THREAD = "fictional-configured";
    const result = await submitAssistant(sql, r, async () => { throw Error("fictional raw CLI error and destination"); });
    expect(result).toEqual({ version: 1, submission_id: r.submission.id, outcome: "uncertain" });
    env.LOR_CHANNEL_THREAD = "";
    expect(await submitAssistant(sql, r, forbidden)).toEqual(result);
    expect(await submitAssistant(sql, { ...r, submission: { ...r.submission, text: "different fictional text" } }, forbidden)).toMatchObject({ outcome: "conflict" });
    // Independent IDs are never blocked by somebody else's uncertain hold.
    env.LOR_CHANNEL_THREAD = "fictional-configured";
    expect(await submitAssistant(sql, request(), async () => {})).toMatchObject({ outcome: "accepted" });
  });

  it("preserves wrapping, sender, quotes and task references and rechecks without visible quote or settings", async () => {
    const task = randomUUID();
    const quoted = await postInbox(sql, { text: "Fictional assistant question\nChoose a paper moon.", thread: "fictional-agent", intentId: task });
    const r = request();
    if (r.submission.origin !== "app") throw Error("fixture");
    r.submission.reply_to = quoted.id;
    let wrapped = "";
    const accepted = await submitAssistant(sql, r, async text => { wrapped = text; });
    expect(wrapped).toContain("From Sumeet via the app");
    expect(wrapped).toContain(`In reply to message ${quoted.id}`);
    expect(wrapped).toContain("> Fictional assistant question\n> Choose a paper moon.");
    expect(wrapped).toContain("only `lor message` reaches him");
    expect(wrapped).toContain(`task ${task}`);
    for (let i = 0; i < 3; i++) await postInbox(sql, { text: `Fictional later message ${i}`, thread: "fictional-agent" });
    const newest = (await readInbox(sql)).messages.at(-1)!;
    await markInboxRead(sql, newest.id);
    expect((await readInbox(sql, { limit: 1 })).messages.some(m => m.id === quoted.id)).toBe(false);
    await sql`DELETE FROM observation WHERE id = ${quoted.id}`;
    env.LOR_CHANNEL_THREAD = ""; env.LOR_T3_BIN = ""; env.LOR_TZ = "UTC";
    expect(await submitAssistant(sql, check(r), forbidden)).toEqual(accepted);
    expect(await submitAssistant(sql, r, forbidden)).toEqual(accepted);
    const fresh = { ...r, submission: { ...r.submission, id: randomUUID() } };
    env.LOR_CHANNEL_THREAD = "fictional-thread"; env.LOR_T3_BIN = "/fictional/command";
    expect(await submitAssistant(sql, fresh, forbidden)).toMatchObject({ outcome: "refused", phase: "preflight", code: "quote-missing" });
    expect(await saved(fresh)).toBeUndefined();
  });

  it("conflicts on changed origin, exact date context, quote or text while rechecking the original day", async () => {
    const r = request("dashboard"); const accepted = await submitAssistant(sql, r, async () => {});
    const id = r.submission.id;
    for (const submission of [
      { id, origin: "dashboard", text: r.submission.text, about: "Today, 2026-12-23" },
      { id, origin: "app", text: r.submission.text, reply_to: null },
      { ...r.submission, text: "Fictional changed text" },
    ]) expect(await submitAssistant(sql, { ...check(r), submission }, forbidden)).toMatchObject({ outcome: "conflict" });
    expect(await submitAssistant(sql, check(r), forbidden)).toEqual(accepted);
    const a = request(); await submitAssistant(sql, a, async () => {});
    expect(await submitAssistant(sql, { ...a, submission: { ...a.submission, reply_to: randomUUID() } }, forbidden)).toMatchObject({ outcome: "conflict" });
  });

  it("makes missing-evidence checks read-only and refuses malformed IDs, dates and app context before reserving", async () => {
    const before = await sql`SELECT * FROM sync_cursor ORDER BY name`;
    const r = request();
    expect(await submitAssistant(sql, check(r), forbidden)).toMatchObject({ outcome: "uncertain" });
    expect(await sql`SELECT * FROM sync_cursor ORDER BY name`).toEqual(before);
    expect(await messages()).toHaveLength(0);
    for (const bad of [
      { ...r, submission: { ...r.submission, id: "bad" } },
      { ...r, submission: { ...r.submission, about: "Today, 2026-12-22" } },
      { ...request("dashboard"), submission: { id: randomUUID(), origin: "dashboard", text: "Fictional", about: "Today, 2026-02-29" } },
    ]) await expect(submitAssistant(sql, bad, forbidden)).rejects.toThrow();
    expect(await sql`SELECT * FROM sync_cursor ORDER BY name`).toEqual(before);
  });

  it.each([null, "", "{", "{}", JSON.stringify({ version: 2 }), JSON.stringify({ state: "accepted", observation_id: randomUUID() })])(
    "holds malformed existing evidence %s without dispatch", async token => {
      const r = request();
      await sql`INSERT INTO sync_cursor (name, token) VALUES (${key(r)}, ${token})`;
      expect(await submitAssistant(sql, r, forbidden)).toMatchObject({ outcome: "uncertain" });
      expect(await submitAssistant(sql, check(r), forbidden)).toMatchObject({ outcome: "uncertain" });
      expect(await saved(r)).toBe(token);
    });

  it("refuses incomplete, contradictory and unrelated receipt or observation evidence", async () => {
    const r = request(); const accepted = await submitAssistant(sql, r, async () => {});
    expect(accepted.outcome).toBe("accepted");
    const token = (await saved(r))!; const e = JSON.parse(token);
    for (const broken of [
      { ...e, destination: { thread: "", executable: "/fictional/command" } },
      { ...e, destination: { ...e.destination, executable: "relative-command" } },
      { ...e, submission_id: randomUUID() }, { ...e, observation_id: randomUUID() },
      { ...e, state: "held" }, { ...e, request_digest: "bad" }, { ...e, at: "yesterday" },
    ]) {
      await sql`UPDATE sync_cursor SET token = ${JSON.stringify(broken)} WHERE name = ${key(r)}`;
      expect(await submitAssistant(sql, r, forbidden)).toMatchObject({ outcome: "uncertain" });
    }
    await sql`UPDATE sync_cursor SET token = ${token} WHERE name = ${key(r)}`;
    const id = e.observation_id;
    const [o] = await sql`SELECT payload FROM observation WHERE id = ${id}`;
    await sql`UPDATE observation SET payload = ${sql.json({ ...o!.payload, text: "Fictional unrelated text" })} WHERE id = ${id}`;
    expect(await submitAssistant(sql, check(r), forbidden)).toMatchObject({ outcome: "uncertain" });
    await sql`DELETE FROM observation WHERE id = ${id}`;
    expect(await submitAssistant(sql, r, forbidden)).toMatchObject({ outcome: "uncertain" });
  });

  it.each(["observation", "receipt"])("keeps a durable hold when the %s write fails after acceptance", async failure => {
    const r = request(); let accepted = 0;
    await sql.unsafe(`CREATE FUNCTION synthetic_submission_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      RAISE EXCEPTION 'synthetic submission failure'; END $$`);
    try {
      if (failure === "observation") await sql.unsafe(`CREATE TRIGGER synthetic_submission_fail BEFORE INSERT ON observation
        FOR EACH ROW WHEN (NEW.device = 'app') EXECUTE FUNCTION synthetic_submission_fail()`);
      else await sql.unsafe(`CREATE TRIGGER synthetic_submission_fail BEFORE UPDATE ON sync_cursor
        FOR EACH ROW WHEN (NEW.name LIKE 'assistant_submission:%') EXECUTE FUNCTION synthetic_submission_fail()`);
      expect(await submitAssistant(sql, r, async () => { accepted++; })).toMatchObject({ outcome: "uncertain" });
      expect(accepted).toBe(1);
      expect(JSON.parse((await saved(r))!).state).toBe("held");
      expect(await messages()).toHaveLength(0);
    } finally {
      await sql.unsafe(`DROP FUNCTION synthetic_submission_fail() CASCADE`);
    }
    expect(await submitAssistant(sql, r, forbidden)).toMatchObject({ outcome: "uncertain" });
    expect(await submitAssistant(sql, check(r), forbidden)).toMatchObject({ outcome: "uncertain" });
  });

  it.each(["hold", "receipt"] as const)("detects a silently skipped %s write", async phase => {
    const r = request();
    const call = vi.fn<SubmissionHandoff>(async () => {});
    await sql.unsafe(`CREATE FUNCTION skip_submission_write() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RETURN NULL; END $$`);
    try {
      await sql.unsafe(`CREATE TRIGGER skip_submission_write BEFORE ${phase === "hold" ? "INSERT" : "UPDATE"} ON sync_cursor
        FOR EACH ROW WHEN (NEW.name LIKE 'assistant_submission:v1:%') EXECUTE FUNCTION skip_submission_write()`);
      for (const body of [r, check(r), r]) {
        expect(await submitAssistant(sql, body, call)).toMatchObject({ outcome: "uncertain" });
      }
      expect(call).toHaveBeenCalledTimes(phase === "hold" ? 0 : 1);
      expect(await messages()).toHaveLength(0);
      if (phase === "hold") expect(await saved(r)).toBeUndefined();
      else expect(JSON.parse((await saved(r))!).state).toBe("held");
    } finally {
      await sql.unsafe("DROP FUNCTION skip_submission_write() CASCADE");
    }
  });

  it("does not dispatch again or claim acceptance from an inbox row without its receipt", async () => {
    const r = request();
    expect(await submitAssistant(sql, r, async () => {})).toMatchObject({ outcome: "accepted" });
    await sql`DELETE FROM sync_cursor WHERE name = ${key(r)}`;
    for (const body of [check(r), r]) {
      expect(await submitAssistant(sql, body, forbidden)).toMatchObject({ outcome: "uncertain" });
    }
    expect(await saved(r)).toBeUndefined();
    expect(await messages()).toHaveLength(1);
  });

  it("does not dispatch against an unrelated preexisting observation", async () => {
    const r = request();
    const id = stableId("assistant-submission-v1", r.submission.id);
    await sql`INSERT INTO observation (id,t_start,device,source,payload) VALUES (${id},now(),'app','channel',${sql.json({ kind: "channel", direction: "out", text: "Fictional unrelated observation" })})`;
    expect(await submitAssistant(sql, r, forbidden)).toMatchObject({ outcome: "uncertain" });
    expect(await saved(r)).toBeUndefined();
    expect((await sql`SELECT payload FROM observation WHERE id = ${id}`)[0]!.payload.text).toBe("Fictional unrelated observation");
  });

  it.each(["hold", "receipt"] as const)("rechecks after losing the acknowledgment of the real SQL %s commit", async phase => {
    const r = request(); let commits = 0; let calls = 0;
    // The SQL transactions really commit. This adapter drops one reply at the
    // database-client boundary, where the caller cannot infer commit success.
    const lostReply = new Proxy(sql, { get(target, property) {
      if (property !== "begin") return Reflect.get(target, property);
      return async (callback: (tx: postgres.TransactionSql) => Promise<unknown>) => {
        const result = await sql.begin(callback);
        if (++commits === (phase === "hold" ? 1 : 2)) throw Error("synthetic connection loss after COMMIT");
        return result;
      };
    } });
    expect(await submitAssistant(lostReply, r, async () => { calls++; })).toMatchObject({ outcome: "uncertain" });
    expect(calls).toBe(phase === "hold" ? 0 : 1);
    expect(JSON.parse((await saved(r))!).state).toBe(phase === "hold" ? "held" : "accepted");
    for (const body of [r, check(r)]) {
      expect(await submitAssistant(sql, body, forbidden)).toMatchObject({ outcome: phase === "hold" ? "uncertain" : "accepted" });
    }
    expect(await messages()).toHaveLength(phase === "hold" ? 0 : 1);
  });
});
