import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { sql } from "../../src/db/client.js";
import { withClock } from "../../src/server/clock.js";
import { localTimeOnDay } from "../../src/shared/localTime.js";
import { getChanges } from "../../src/server/memory/changes.js";
import { dayTimeline } from "../../src/server/memory/timeline.js";
import { agentLog } from "../../src/server/memory/agentLog.js";
import { handleApi } from "../../src/server/api/v1.js";
import { recordObservation } from "../../src/server/observations.js";
import { readInbox, sendFlags } from "../../src/server/channel/channel.js";
import { env } from "../../src/server/env.js";
import { dbDescribe } from "./helpers.js";

dbDescribe("mail effects through the real CLI, API and database", () => {
  let url: string;
  const homes: string[] = [];
  afterEach(() => { vi.restoreAllMocks(); for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true }); });
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const reply = await handleApi(new Request(`http://localhost${req.url}`, {
      method: req.method, headers: req.headers as Record<string, string>,
      ...(req.method === "GET" ? {} : { body: Buffer.concat(chunks).toString() }),
    }));
    res.writeHead(reply.status, Object.fromEntries(reply.headers));
    res.end(await reply.text());
  });
  beforeAll(async () => {
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(() => new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve())));

  async function cli(thread: string, ...args: string[]) {
    return command(process.execPath, ["cli/lor.mjs", ...args], { LOR_THREAD: thread });
  }

  async function command(executable: string, args: string[], settings: NodeJS.ProcessEnv = {}) {
    return new Promise<{ code: number | null; data: any; err: string }>((resolve, reject) => {
      const child = spawn(executable, args, {
        env: { ...process.env, LOR_ENV_FILE: "/dev/null", LOR_NO_JOBS: "1", LOR_URL: url,
          LOR_AGENT_TOKEN: "test-agent-token-000", ...settings },
      });
      let out = "", err = "";
      child.stdout.on("data", chunk => { out += chunk; });
      child.stderr.on("data", chunk => { err += chunk; });
      child.on("error", reject);
      child.on("close", code => resolve({ code, data: out ? (() => { try { return JSON.parse(out); } catch { return out; } })() : null, err }));
    });
  }

  async function queue(...gmailIds: string[]) {
    const ids = [];
    for (const gmailId of gmailIds) {
      const { id } = await recordObservation(sql, {
        source: "gmail", device: "fictional", title: "Fictional mail", tStart: new Date(),
        payload: { gmail_id: gmailId, thread_id: "fictional-thread", from: "sender@example.com", entity_id: null },
      });
      ids.push(id);
    }
    await sql`INSERT INTO wake_queue (gmail_thread_id, observation_ids, first_seen, last_seen, priority)
      VALUES ('fictional-thread', ${ids}, now(), now(), true)`;
    return ids;
  }

  it("holds only the Gmail ID with a committed message after the process exits without acknowledgement", async () => {
    await queue("abc", "def");
    expect(await cli("attempt-one", "message", "Fictional reminder", "--mail", "abc")).toMatchObject({ code: 0 });
    const pending = await cli("next-process", "mail", "pending");
    expect(pending.data.messages.map((m: { gmail_id: string }) => m.gmail_id)).toEqual(["def"]);
    expect(pending.data.recovery).toMatchObject([{ gmail_id: "abc", effects: [{ thread: "attempt-one", kind: "inbox", state: "complete" }] }]);
    expect(await cli("attempt-two", "message", "Fictional reminder", "--mail", "abc")).toMatchObject({ code: 6 });
  });

  it("records a created flag once, leaves its normal inbox notification intact, and permits distinct Gmail IDs", async () => {
    await queue("abc", "def");
    const create = (...extra: string[]) => ["intent", "create", "--type", "task", "--title", "Fictional reply", "--flag", "Needs an answer", ...extra];
    const first = await cli("first", ...create("--mail", "abc"));
    expect(first.code, first.err).toBe(0);
    expect(await sendFlags(sql)).toEqual({ sent: 1 });
    expect((await readInbox(sql)).messages).toMatchObject([{ text: "Needs you: Fictional reply\nNeeds an answer" }]);
    expect(await cli("retry", ...create("--mail", "abc"))).toMatchObject({ code: 6 });
    expect(await cli("retry", "task", "flag", first.data.id, "Needs an answer", "--mail", "abc")).toMatchObject({ code: 6 });
    expect(await sendFlags(sql)).toEqual({ sent: 0 });
    const second = await cli("retry", ...create("--mail", "def", "--quiet"));
    expect(second).toMatchObject({ code: 0 });
    expect(await sendFlags(sql)).toEqual({ sent: 0 });
    expect(await cli("retry", "task", "flag", second.data.id, "A new reason", "--mail", "def")).toMatchObject({ code: 0 });
    expect(await sendFlags(sql)).toEqual({ sent: 1 });
    expect(await cli("third", "task", "flag", second.data.id, "A new reason", "--mail", "def")).toMatchObject({ code: 6 });
    expect(await sendFlags(sql)).toEqual({ sent: 0 });
    expect(await sql`SELECT id FROM intent WHERE title = 'Fictional reply'`).toHaveLength(2);
  });

  it("enforces batch provenance in the API, allows multiple effects in one run, and rolls back a failed local write", async () => {
    await queue("abc", "def");
    expect(await cli("first", "mail", "begin", "abc", "def")).toMatchObject({ code: 0 });
    expect(await cli("first", "message", "Missing provenance")).toMatchObject({ code: 6, err: expect.stringContaining("mail-id-required") });
    expect(await cli("first", "intent", "create", "--type", "task", "--title", "Missing provenance")).toMatchObject({ code: 6 });
    expect(await cli("first", "message", "Outside batch", "--mail", "fed")).toMatchObject({ code: 6 });
    // Attachment rejection happens inside the transaction, with no receipt.
    expect((await cli("first", "message", "No local effect", "--attach", "/fictional/missing.txt", "--mail", "abc")).code).not.toBe(0);
    expect((await cli("reader", "mail", "pending")).data.recovery).toEqual([]);
    expect(await cli("first", "message", "First part", "--mail", "abc")).toMatchObject({ code: 0 });
    expect(await cli("first", "message", "Second part", "--mail", "abc")).toMatchObject({ code: 0 });
    expect(await cli("first", "message", "Same batch, another ID", "--mail", "def")).toMatchObject({ code: 0 });
    expect((await cli("reader", "mail", "pending")).data.recovery).toHaveLength(2);
  });

  it("acknowledges only named observations and retains audited release history", async () => {
    const [abc, def] = await queue("abc", "def");
    expect(await cli("first", "message", "Fictional reminder", "--mail", "abc")).toMatchObject({ code: 0 });
    await cli("reader", "mail", "pending");
    expect((await readInbox(sql)).messages.map(m => m.text)).toEqual(["Fictional reminder"]);
    expect(await cli("runner:mail", "mail", "notify-held")).toMatchObject({ code: 0 });
    expect(await cli("runner:mail", "mail", "notify-held")).toMatchObject({ code: 0 });
    expect((await readInbox(sql)).messages.filter(m => m.text.includes("Automatic replay is held"))).toHaveLength(1);
    expect(await cli("operator", "mail", "retry", abc!)).toMatchObject({ code: 2 });
    expect(await cli("operator", "mail", "retry", abc!, "--note", "Inspected the stopped run; remaining action is safe")).toMatchObject({ code: 0, data: { released: 1 } });
    expect((await cli("reader", "mail", "pending")).data.messages).toHaveLength(2);
    expect(await cli("second", "message", "Remaining action", "--mail", "abc")).toMatchObject({ code: 0 });
    const [receipt] = await sql`SELECT payload FROM observation WHERE payload->>'kind' = 'mail_effects'`;
    expect(receipt!.payload.effects[0].released).toMatchObject({ thread: "operator", note: "Inspected the stopped run; remaining action is safe" });
    expect(await cli("runner:mail", "mail", "done", abc!)).toMatchObject({ data: { removed: 1 } });
    expect(await cli("runner:mail", "mail", "done", abc!)).toMatchObject({ data: { removed: 0 } });
    expect((await cli("reader", "mail", "pending")).data.observation_ids).toEqual([def]);
    expect(await cli("late-run", "message", "Late replay", "--mail", "abc")).toMatchObject({ code: 6 });
  });

  it("inspecting an active run is read-only and the model cannot acknowledge or release its own work", async () => {
    const [id] = await queue("abc");
    expect(await cli("model", "mail", "begin", "abc")).toMatchObject({ code: 0 });
    expect(await cli("model", "message", "Normal alert", "--mail", "abc")).toMatchObject({ code: 0 });
    expect((await cli("operator", "mail", "pending")).data.recovery).toHaveLength(1);
    expect(await cli("model", "mail", "retry", id!, "--note", "Assume it is safe")).toMatchObject({ code: 6 });
    expect(await cli("model", "mail", "done", id!)).toMatchObject({ code: 6 });
    expect(await cli("model", "mail", "notify-held")).toMatchObject({ code: 6 });
    expect(await cli("runner:mail", "mail", "done", id!)).toMatchObject({ code: 0, data: { removed: 1 } });
    expect(await cli("runner:mail", "mail", "notify-held")).toMatchObject({ code: 0 });
    expect((await readInbox(sql)).messages.map(m => m.text)).toEqual(["Normal alert"]);
  });

  it("keeps run IDs and receipts out of the change feed and timeline without hiding the real log", async () => {
    const day = "2026-07-15";
    const cutoff = localTimeOnDay(env.LOR_TZ, day, "12:00");
    await queue("abc");
    await cli("model", "mail", "begin", "abc");
    expect(await cli("model", "message", "Normal alert", "--mail", "abc")).toMatchObject({ code: 0 });
    const log = await agentLog(sql, { thread: "model", text: "Checked the forecast" });
    // PostgreSQL arrival time can be ahead of a fresh JS Date in the same
    // millisecond. Put the receipts on the cutoff and the log just past it.
    const rows = await sql`UPDATE observation SET
      t_start = ${cutoff}, t_end = ${cutoff},
      ingested_at = ${cutoff}::timestamptz + CASE WHEN id = ${log.id}
        THEN interval '406 microseconds' ELSE interval '0' END
      WHERE source = 'agent' RETURNING kind`;
    expect(rows.map(r => r.kind)).toEqual(expect.arrayContaining(["mail_run", "mail_effects"]));
    const read = (since: Date, until: Date) => withClock(until, () => getChanges(sql, since));
    const agent = (changes: Awaited<ReturnType<typeof getChanges>>) =>
      changes.results.find(g => g.kind === "observation:agent");
    const first = await read(new Date(+cutoff - 1), cutoff);
    expect(agent(first)).toBeUndefined();
    const next = await read(new Date(first.until), new Date(+cutoff + 1));
    expect(agent(next)).toMatchObject({ count: 1, items: [{ id: log.id }] });
    expect(agent(await read(new Date(next.until), new Date(+cutoff + 2)))).toBeUndefined();
    // When all three coexist in one response, both the count and the
    // item list must still exclude the two internal rows.
    const spanning = await read(new Date(first.since), new Date(next.until));
    expect(agent(spanning)).toEqual(agent(next));
    const timeline = await dayTimeline(sql, day);
    expect(timeline.filter(row => row.source === "agent").map(row => row.id)).toEqual([log.id]);
  });

  it("holds an ambiguous real WhatsApp transport call without assuming transport idempotency", async () => {
    const [abc, other] = await queue("abc", "def");
    const oldKey = env.LOR_CHANNEL_KEY, oldThread = env.LOR_CHANNEL_THREAD;
    env.LOR_CHANNEL_KEY = "fictional-key";
    env.LOR_CHANNEL_THREAD = "fictional-inbox";
    await sql`INSERT INTO sync_cursor (name, token) VALUES ('channel_recipient', 'fictional-recipient')`;
    let accepted = 0;
    // Exercise whatsappChannel.send itself. Every request is accepted afresh,
    // then its reply is lost. This fake grants no retry key or delivery query.
    vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
      expect(String(input)).toBe("https://api.whatsapp.com/agent/v1/messages");
      accepted++;
      throw new TypeError("connection lost after acceptance");
    });
    try {
      expect((await cli("first", "message", "Fictional external reminder", "--whatsapp", "--mail", "abc")).code).not.toBe(0);
      expect(accepted).toBe(1);
      expect((await cli("reader", "mail", "pending")).data).toMatchObject({ due: true, recovery: [{ gmail_id: "abc", effects: [{ state: "uncertain" }] }] });
      expect(await cli("second", "message", "Fictional external reminder", "--whatsapp", "--mail", "abc")).toMatchObject({ code: 6 });
      expect(await cli("first", "message", "Fictional external reminder", "--whatsapp", "--mail", "abc")).toMatchObject({ code: 6 });
      expect(accepted).toBe(1);
      // A successful model turn can say "handled" after a failed tool call.
      expect(await cli("runner:mail", "mail", "done", abc!, other!)).toMatchObject({ data: { removed: 1, held: [abc] } });
      expect((await cli("operator", "mail", "pending")).data.recovery).toMatchObject([{ gmail_id: "abc" }]);
      expect(await cli("operator", "mail", "done", abc!)).toMatchObject({ data: { removed: 1 } });
    } finally { env.LOR_CHANNEL_KEY = oldKey; env.LOR_CHANNEL_THREAD = oldThread; }
  });

  it("leaves a failed WhatsApp preflight eligible for retry", async () => {
    await queue("abc");
    expect((await cli("first", "message", "No recipient configured", "--whatsapp", "--mail", "abc")).code).not.toBe(0);
    expect((await cli("reader", "mail", "pending")).data).toMatchObject({ due: true, messages: [{ gmail_id: "abc" }], recovery: [] });
  });

  it("holds a partially delivered multi-part message and records a fully delivered message without replay", async () => {
    await queue("abc", "def");
    const oldKey = env.LOR_CHANNEL_KEY, oldThread = env.LOR_CHANNEL_THREAD;
    env.LOR_CHANNEL_KEY = "fictional-key";
    env.LOR_CHANNEL_THREAD = "fictional-inbox";
    await sql`INSERT INTO sync_cursor (name, token) VALUES ('channel_recipient', 'fictional-recipient')`;
    let accepted = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
      expect(String(input)).toBe("https://api.whatsapp.com/agent/v1/messages");
      accepted++;
      if (accepted === 2) throw new TypeError("second part accepted; reply lost");
      return new Response(JSON.stringify({ messages: [{ id: `fictional-delivery-${accepted}` }] }));
    });
    try {
      expect((await cli("first", "message", "x".repeat(9000), "--whatsapp", "--mail", "abc")).code).not.toBe(0);
      expect(accepted).toBe(2);
      expect(await sql`SELECT id FROM observation WHERE device = 'whatsapp'`).toHaveLength(0);
      const complete = await cli("first", "message", "Fictional complete delivery", "--whatsapp", "--mail", "def");
      expect(complete.code, complete.err).toBe(0);
      expect(accepted).toBe(3);
      const pending = (await cli("reader", "mail", "pending")).data;
      expect(pending).toMatchObject({ due: false, recovery: [
        { gmail_id: "abc", effects: [{ state: "uncertain" }] },
        { gmail_id: "def", effects: [{ state: "complete", result: { id: complete.data.id } }] },
      ] });
      expect(await cli("second", "message", "Would repeat", "--whatsapp", "--mail", "def")).toMatchObject({ code: 6 });
      expect(accepted).toBe(3);
    } finally { env.LOR_CHANNEL_KEY = oldKey; env.LOR_CHANNEL_THREAD = oldThread; }
  });

  it("retains uncertainty across a server process death after transport acceptance", async () => {
    await queue("abc");
    const home = mkdtempSync(path.join(tmpdir(), "lor-mail-server-crash-"));
    homes.push(home);
    const accepted = path.join(home, "accepted");
    expect(await command(process.execPath, ["--import", path.resolve("node_modules/tsx/dist/loader.mjs"),
      "tests/fixtures/mail-external-crash.ts", "abc", accepted])).toMatchObject({ code: 42 });
    expect(readFileSync(accepted, "utf8")).toBe("accepted\n");
    // No successful outbound receipt exists. The pre-send intent alone must
    // stop a new process, since transport acceptance cannot be queried.
    expect(await sql`SELECT id FROM observation WHERE device = 'whatsapp'`).toHaveLength(0);
    expect((await cli("fresh-server", "mail", "pending")).data).toMatchObject({ due: false, recovery: [{ effects: [{ thread: "crashed-server", state: "uncertain" }] }] });
    expect(await cli("fresh-run", "message", "Would duplicate", "--mail", "abc")).toMatchObject({ code: 6 });
    expect(readFileSync(accepted, "utf8")).toBe("accepted\n");
  });

  it("serializes two competing mail effects for one Gmail ID", async () => {
    await queue("abc");
    const results = await Promise.all([cli("first", "message", "Fictional reminder", "--mail", "abc"),
      cli("second", "message", "Fictional reminder", "--mail", "abc")]);
    expect(results.map(r => r.code).sort()).toEqual([0, 6]);
    expect((await readInbox(sql)).messages.filter(m => m.text === "Fictional reminder")).toHaveLength(1);
  });

  it("rolls back the message and new flag if their receipt cannot be persisted", async () => {
    await queue("abc");
    await sql.unsafe(`CREATE FUNCTION reject_mail_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'fictional receipt failure'; END $$`);
    await sql.unsafe(`CREATE TRIGGER reject_mail_receipt BEFORE INSERT ON observation FOR EACH ROW
      WHEN (NEW.payload->>'kind' = 'mail_effects') EXECUTE FUNCTION reject_mail_receipt()`);
    try {
      expect((await cli("first", "message", "Must roll back", "--mail", "abc")).code).not.toBe(0);
      expect((await cli("first", "intent", "create", "--type", "task", "--title", "Must roll back", "--flag", "Fictional reason", "--mail", "abc")).code).not.toBe(0);
      expect((await readInbox(sql)).messages).toHaveLength(0);
      expect(await sql`SELECT id FROM intent WHERE title = 'Must roll back'`).toHaveLength(0);
      expect((await cli("reader", "mail", "pending")).data).toMatchObject({ due: true, recovery: [] });
    } finally {
      await sql.unsafe("DROP TRIGGER reject_mail_receipt ON observation");
      await sql.unsafe("DROP FUNCTION reject_mail_receipt()");
    }
  });

  it("preserves atomic ordinary intent creation when no mail run is involved", async () => {
    const missingParent = "00000000-0000-4000-8000-000000000001";
    expect((await cli("ordinary-session", "intent", "create", "--type", "task", "--title", "Fictional orphan", "--parent", missingParent)).code).not.toBe(0);
    expect(await sql`SELECT id FROM intent WHERE title = 'Fictional orphan'`).toHaveLength(0);
    expect(await cli("ordinary-session", "message", "Ordinary in-app message")).toMatchObject({ code: 0 });
    expect((await readInbox(sql)).messages).toMatchObject([{ text: "Ordinary in-app message" }]);
  });

  function runner(scenario: string) {
    const home = mkdtempSync(path.join(tmpdir(), "lor-mail-replay-"));
    homes.push(home);
    const bin = path.join(home, "bin");
    mkdirSync(bin);
    symlinkSync(process.execPath, path.join(bin, "node"));
    writeFileSync(path.join(home, "scenario"), scenario);
    writeFileSync(path.join(bin, "lor"), `#!${process.execPath}
const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === 'mail' && args[1] === 'done' && readFileSync(process.env.HOME+'/scenario','utf8') === 'lost-ack') process.exit(42);
const result = spawnSync(${JSON.stringify(process.execPath)}, [${JSON.stringify(path.resolve("cli/lor.mjs"))}, ...args], {stdio:'inherit',env:{...process.env,LOR_AGENT_TOKEN:'test-agent-token-000'}});
process.exit(result.status ?? 1);
`, { mode: 0o755 });
    writeFileSync(path.join(bin, "codex"), `#!${process.execPath}
const { readFileSync, writeFileSync, appendFileSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
readFileSync(0,'utf8');
appendFileSync(process.env.HOME+'/launches',process.env.LOR_THREAD+'\\n');
const scenario = readFileSync(process.env.HOME+'/scenario','utf8');
console.log(JSON.stringify({type:'thread.started',thread_id:'fictional-session'}));
if (scenario === 'no-effect') process.exit(42);
const args = ['message', 'Fictional runner reminder'];
if (scenario === 'uncertain-handled') args.push('--whatsapp');
if (scenario !== 'missing-provenance') args.push('--mail',scenario === 'handle-def' ? 'def' : 'abc');
const result = spawnSync('lor', args, {stdio:['ignore','ignore','inherit'],env:process.env});
if (result.status !== 0 && scenario !== 'uncertain-handled') process.exit(result.status ?? 1);
if (scenario === 'crash-after-effect') process.exit(42);
const output = process.argv[process.argv.indexOf('--output-last-message')+1];
writeFileSync(output, 'handled: '+(scenario === 'handle-def' ? 'def' : 'abc')+' unknown');
console.log(JSON.stringify({type:'item.completed',item:{type:'command_execution',status:'completed'}}));
console.log(JSON.stringify({type:'turn.completed'}));
`, { mode: 0o755 });
    return { home, set: (next: string) => writeFileSync(path.join(home, "scenario"), next),
      run: () => command("runner/mail.sh", [], { HOME: home, PATH: `${bin}:/usr/bin:/bin`, LOR_ASSISTANT_DIR: home }),
      launches: () => readFileSync(path.join(home, "launches"), "utf8").trim().split("\n") };
  }

  it("runs the actual scripts: a crash after a message holds that ID while the untouched ID is retried and acknowledged", async () => {
    await queue("abc", "def");
    const f = runner("crash-after-effect");
    expect((await f.run()).code).not.toBe(0);
    f.set("handle-def");
    expect(await f.run()).toMatchObject({ code: 0, err: expect.stringContaining("abc held for recovery") });
    expect(f.launches()).toHaveLength(2);
    expect(f.launches()[0]).not.toBe(f.launches()[1]);
    expect((await cli("reader", "mail", "pending")).data).toMatchObject({ due: false, recovery: [{ gmail_id: "abc" }] });
    expect(await f.run()).toMatchObject({ code: 0 });
    expect(f.launches()).toHaveLength(2);
    expect((await readInbox(sql)).messages.filter(m => m.text.includes("Automatic replay is held"))).toHaveLength(1);
  });

  it.each(["no-effect", "missing-provenance"])("the actual runner retries %s work because it made no effect", async scenario => {
    await queue("abc");
    const f = runner(scenario);
    expect((await f.run()).code).not.toBe(0);
    expect((await cli("reader", "mail", "pending")).data).toMatchObject({ due: true, recovery: [] });
    f.set("success");
    expect(await f.run()).toMatchObject({ code: 0 });
    expect(await sql`SELECT * FROM wake_queue`).toHaveLength(0);
  });

  it("keeps a lost delivery queued when the model still names it as handled", async () => {
    await queue("abc");
    const oldKey = env.LOR_CHANNEL_KEY, oldThread = env.LOR_CHANNEL_THREAD;
    env.LOR_CHANNEL_KEY = "fictional-key";
    env.LOR_CHANNEL_THREAD = "fictional-inbox";
    await sql`INSERT INTO sync_cursor (name, token) VALUES ('channel_recipient', 'fictional-recipient')`;
    const send = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("lost reply after acceptance"));
    try {
      const f = runner("uncertain-handled");
      expect((await f.run()).code).toBe(0);
      expect((await readInbox(sql)).messages).toHaveLength(0);
      expect(await f.run()).toMatchObject({ code: 0, err: expect.stringContaining("abc held for recovery") });
      expect(f.launches()).toHaveLength(1);
      expect(send).toHaveBeenCalledOnce();
      expect((await readInbox(sql)).messages).toHaveLength(1);
      expect((await cli("reader", "mail", "pending")).data.recovery).toMatchObject([{ gmail_id: "abc", effects: [{ state: "uncertain" }] }]);
    } finally { env.LOR_CHANNEL_KEY = oldKey; env.LOR_CHANNEL_THREAD = oldThread; }
  });

  it("the actual runner holds a successful message when the acknowledgement command fails", async () => {
    await queue("abc");
    const f = runner("lost-ack");
    expect((await f.run()).code).not.toBe(0);
    f.set("success");
    expect(await f.run()).toMatchObject({ code: 0 });
    expect(f.launches()).toHaveLength(1);
    expect((await cli("reader", "mail", "pending")).data.recovery).toMatchObject([{ gmail_id: "abc" }]);
  });
});
