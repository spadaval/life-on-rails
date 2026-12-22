import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { parseSubmissionResult, type SubmissionRequest } from "../../src/shared/assistantSubmission.js";
import { handleAssistantRequest } from "../../src/server/assistantHttp.js";
import { env } from "../../src/server/env.js";
import { captureWork, workList } from "../../src/server/work.js";
import { dbDescribe } from "./helpers.js";

const request = (): SubmissionRequest => ({ version: 1, action: "submission-submit", submission: {
  id: randomUUID(), origin: "app", text: "Fictional observatory question", reply_to: null,
} });
const check = (r: SubmissionRequest) => ({ ...r, action: "submission-check" });
const saved = (r: SubmissionRequest) => sql<{ token: string }[]>`SELECT token FROM sync_cursor WHERE name = ${`assistant_submission:v1:${r.submission.id}`}`;
let directory: string;
const children: ChildProcess[] = [];
const original = { ...env };
const recordings = (): { args: string[]; text: string }[] => readFileSync(path.join(directory, "recordings"), "utf8").split("\n").filter(Boolean).map(line => JSON.parse(line));
async function server(options: { pause?: "before" | "after"; thread?: string; executable?: string } = {}) {
  const child = spawn(process.execPath, ["--import", "tsx", "tests/fixtures/assistant-submission-server.ts"], {
    stdio: ["ignore", "pipe", "pipe", "ipc"], env: { ...process.env, LOR_ENV_FILE: "/dev/null", LOR_NO_JOBS: "1",
      LOR_CHANNEL_THREAD: options.thread ?? "fictional-original-thread", LOR_T3_BIN: options.executable ?? path.join(directory, "receiver.mjs"),
      SUBMISSION_RECORDING: directory, SUBMISSION_PAUSE: options.pause ?? "" },
  });
  children.push(child);
  let diagnostics = "";
  child.stderr?.on("data", chunk => { diagnostics += chunk; });
  const events: { phase: string; port?: number }[] = [];
  const waiters = new Map<string, (event: { phase: string; port?: number }) => void>();
  child.on("message", event => {
    const message = event as { phase: string; port?: number };
    events.push(message); waiters.get(message.phase)?.(message);
  });
  const phase = (name: string) => new Promise<{ phase: string; port?: number }>((resolve, reject) => {
    const prior = events.find(e => e.phase === name);
    if (prior) { resolve(prior); return; }
    waiters.set(name, resolve);
    child.once("exit", () => reject(Error(`fixture exited before ${name}: ${diagnostics}`)));
    child.once("error", reject);
  });
  const ready = await phase("ready");
  const url = `http://127.0.0.1:${ready.port}/device/assistant`;
  const post = (body: unknown) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { child, phase, url, post, kill: async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, "exit"); child.kill("SIGKILL"); await exited;
  } };
}

dbDescribe("assistant submission real HTTP, processes and independent receiver counts", () => {
  beforeEach(() => {
    directory = mkdtempSync(path.join(tmpdir(), "lor-submission-"));
    writeFileSync(path.join(directory, "recordings"), "");
    writeFileSync(path.join(directory, "receiver.mjs"), `#!${process.execPath}
import { appendFileSync, readFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(path.join(directory, "recordings"))}, JSON.stringify({args:process.argv.slice(2),text:readFileSync(0,'utf8')})+'\\n');
`, { mode: 0o700 });
  });
  afterEach(async () => {
    for (const child of children.splice(0)) {
      if (child.exitCode === null && child.signalCode === null) { const exit = once(child, "exit"); child.kill("SIGKILL"); await exit; }
    }
    Object.assign(env, original);
    if (directory) rmSync(directory, { recursive: true, force: true });
  });

  it("races first requests in separate HTTP processes and rechecks acceptance after a real restart", async () => {
    const a = await server(), b = await server();
    const r = request();
    const responses = await Promise.all([a.post(r), b.post(r)]);
    const results = await Promise.all(responses.map(response => response.json()));
    expect(results.every(result => ["accepted", "uncertain"].includes(result.outcome))).toBe(true);
    expect(results.some(result => result.outcome === "accepted")).toBe(true);
    expect(recordings()).toHaveLength(1);
    expect(recordings()[0]!.args).toEqual(["thread", "send", "fictional-original-thread", "-"]);
    expect(await sql`SELECT id FROM observation WHERE payload->>'submission_id' = ${r.submission.id}`).toHaveLength(1);
    await a.kill(); await b.kill();
    const restarted = await server({ thread: "", executable: "/missing/fictional-command" });
    const response = await restarted.post(check(r));
    expect(response.status).toBe(200);
    expect(parseSubmissionResult(await response.json(), r.submission.id)).toMatchObject({ outcome: "accepted" });
    expect(recordings()).toHaveLength(1);
  }, 30_000);

  it.each(["before", "after"] as const)("kills the server %s receiver acceptance, then checks and repeats the first request without another command", async pause => {
    const paused = await server({ pause }); const r = request();
    const pending = paused.post(r).catch(() => null);
    await paused.phase(pause);
    expect(JSON.parse((await saved(r))[0]!.token).state).toBe("held");
    expect(recordings()).toHaveLength(pause === "before" ? 0 : 1);
    const observer = await server();
    const checking = await observer.post(check(r));
    expect(checking.status).toBe(202);
    expect(await checking.json()).toMatchObject({ outcome: "uncertain" });
    await paused.kill(); await pending;
    const restarted = await server();
    for (const body of [check(r), r]) {
      const result = await restarted.post(body);
      expect(result.status).toBe(202);
      expect(await result.json()).toEqual({ version: 1, submission_id: r.submission.id, outcome: "uncertain" });
    }
    expect(recordings()).toHaveLength(pause === "before" ? 0 : 1);
    expect(await sql`SELECT id FROM observation WHERE payload->>'submission_id' = ${r.submission.id}`).toHaveLength(0);
    // An unrelated operation can still be sent after restart.
    expect((await restarted.post(request())).status).toBe(200);
    expect(recordings()).toHaveLength(pause === "before" ? 1 : 2);
  }, 30_000);

  it("freezes the original private destination while settings change before the command", async () => {
    const fixture = await server({ pause: "before" }); const r = request();
    const pending = fixture.post(r);
    await fixture.phase("before");
    const hold = JSON.parse((await saved(r))[0]!.token);
    expect(hold.destination.thread).toBe("fictional-original-thread");
    fixture.child.send("retarget");
    const accepted = await pending;
    expect(accepted.status).toBe(200);
    expect(await accepted.json()).toMatchObject({ outcome: "accepted" });
    expect(recordings()).toHaveLength(1);
    expect(recordings()[0]!.args).toEqual(["thread", "send", "fictional-original-thread", "-"]);
    expect(JSON.parse((await saved(r))[0]!.token).destination).toEqual(hold.destination);
  }, 15_000);

  it("holds an unclear CLI result after the receiver recorded acceptance without leaking diagnostics", async () => {
    const executable = path.join(directory, "unclear-receiver.mjs");
    writeFileSync(executable, readFileSync(path.join(directory, "receiver.mjs"), "utf8") +
      "\nprocess.stderr.write('fictional private CLI diagnostic');process.exit(7);\n", { mode: 0o700 });
    const fixture = await server({ executable }); const r = request();
    expect(await (await fixture.post(r)).json()).toEqual({ version: 1, submission_id: r.submission.id, outcome: "uncertain" });
    for (const body of [r, check(r)]) expect(await (await fixture.post(body)).json()).toMatchObject({ outcome: "uncertain" });
    expect(recordings()).toHaveLength(1);
    expect(await sql`SELECT id FROM observation WHERE payload->>'submission_id' = ${r.submission.id}`).toHaveLength(0);
  }, 15_000);

  it("distinguishes conflict and preflight refusal at HTTP 409, sanitizes uncertainty, and checks absent evidence without writes", async () => {
    const off = await server({ thread: "" }); const r = request();
    const refusal = await off.post(r);
    expect(refusal.status).toBe(409);
    const refusalBody = await refusal.json();
    expect(parseSubmissionResult(refusalBody, r.submission.id)).toMatchObject({ outcome: "refused", phase: "preflight" });
    expect(await saved(r)).toHaveLength(0);
    const working = await server();
    const accepted = await working.post(r); expect(accepted.status).toBe(200);
    const conflict = await off.post({ ...r, submission: { ...r.submission, text: "Fictional changed message" } });
    expect(conflict.status).toBe(409);
    expect(parseSubmissionResult(await conflict.json(), r.submission.id)).toMatchObject({ outcome: "conflict" });
    const noCommand = await server({ executable: "/missing/fictional-private-destination" }); const other = request();
    const unknown = await noCommand.post(other);
    expect(unknown.status).toBe(202);
    expect(await unknown.json()).toEqual({ version: 1, submission_id: other.submission.id, outcome: "uncertain" });
    const before = await sql`SELECT * FROM sync_cursor ORDER BY name`;
    const absent = request();
    expect(await (await working.post(check(absent))).json()).toMatchObject({ outcome: "uncertain" });
    expect(await sql`SELECT * FROM sync_cursor ORDER BY name`).toEqual(before);
    expect(recordings()).toHaveLength(1);
  }, 30_000);

  it("rejects dashboard and malformed versioned bodies on the app endpoint and preserves legacy send/read/work", async () => {
    const fixture = await server(); const r = request();
    for (const bad of [
      { ...r, submission: { ...r.submission, about: "Today, 2026-12-22" } },
      { ...r, submission: { id: randomUUID(), origin: "dashboard", text: "Fictional", about: "Today, 2026-12-22" } },
      { ...r, version: 2 }, { ...r, submission: { ...r.submission, id: "bad" } },
      { ...r, submission: { ...r.submission, text: "x\u0000y" } },
      { ...r, submission: { ...r.submission, text: "\ud83dx" } },
      { ...r, submission: { ...r.submission, text: "x\udc00" } },
      { ...r, submission: { ...r.submission, text: "x".repeat(16001) } },
      { ...r, submission: { ...r.submission, text: "🌙".repeat(8000) + "x" } },
    ]) expect((await fixture.post(bad)).status).toBe(400);
    expect(await saved(r)).toHaveLength(0); expect(recordings()).toHaveLength(0);
    const legacy = await fixture.post({ action: "send", text: "Fictional legacy message" });
    expect(await legacy.json()).toEqual({ ok: true });
    expect(recordings()).toHaveLength(1);
    const inbox = await (await fetch(fixture.url)).json();
    const read = await fixture.post({ action: "read", id: inbox.messages[0].id });
    expect(await read.json()).toEqual({ ok: true });
    await captureWork(sql, { source_thread: "fictional-source", thread: "fictional-agent", key: "submission-http-task",
      title: "Fictional work", why: "Exercise unrelated existing action", state: "proposed" });
    const [ticket] = await workList(sql);
    expect(await (await fixture.post({ action: "later", id: ticket!.id, version: ticket!.version })).json()).toEqual({ ok: true });
    expect((await workList(sql))[0]!.state).toBe("later");
    // The previous server's work parser also refuses these distinct new actions.
    const { decideWork } = await import("../../src/server/work.js");
    await expect(decideWork(sql, r)).rejects.toThrow();
    expect(recordings()).toHaveLength(1);
  }, 30_000);

  it("retains existing HTTP guards and never derives send authority from an error status", async () => {
    const r = request();
    for (const init of [
      { method: "POST", headers: { "Content-Type": "application/json", "Sec-Fetch-Site": "cross-site" }, body: JSON.stringify(r) },
      { method: "POST", body: JSON.stringify(r) }, { method: "DELETE" },
    ]) expect((await handleAssistantRequest(new Request("http://localhost/device/assistant", init), sql)).status).toBe(403);
    expect((await handleAssistantRequest(new Request("http://localhost/device/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" }), sql)).status).toBe(400);
    expect(await saved(r)).toHaveLength(0);
    expect(recordings()).toHaveLength(0);
  });
});
