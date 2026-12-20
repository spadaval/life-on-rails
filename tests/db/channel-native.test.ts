import { spawn } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { env } from "../../src/server/env.js";
import { pollOnce, postInbox, receive, replyInbox } from "../../src/server/channel/channel.js";
import type { ChannelPort, InboundMessage } from "../../src/server/channel/client.js";
import { localNative, nativeOrigin } from "../../src/server/channel/t3-native.js";
import { nativeFixture } from "../fixtures/t3-native.js";
import { dbDescribe } from "./helpers.js";

const original = { ...env };
let dir: string;
let fixture: Awaited<ReturnType<typeof nativeFixture>>;
const message = (id = "wamid.synthetic.native", body = "fictional incoming message"): InboundMessage => ({ id, from: "fictional-user", timestamp: "1793000000", type: "text", text: { body } });
const forbidden = async (): Promise<never> => { throw Error("unexpected outbound operation"); };
const port = (m = message()): ChannelPort => ({ updates: async () => ({ messages: [m], nextOffset: 9 }), markRead: async () => {}, send: forbidden, download: forbidden, upload: forbidden });
const attempts = () => sql<{ token: string }[]>`SELECT token FROM sync_cursor WHERE name LIKE 'channel_t3_attempt:%'`;
const pending = async () => {
  expect(await attempts()).toHaveLength(1);
  expect(await sql`SELECT 1 FROM observation WHERE device = 'whatsapp'`).toHaveLength(0);
  expect(await sql`SELECT 1 FROM sync_cursor WHERE name = 'channel_offset'`).toHaveLength(0);
};
const run = () => pollOnce(sql, port(), forbidden);
const native = () => localNative(env.LOR_CHANNEL_T3_NATIVE_BASE_DIR, env.LOR_CHANNEL_T3_NATIVE_URL, env.LOR_CHANNEL_THREAD, env.LOR_T3_BIN);

dbDescribe("short-lived native inbound receipts", () => {
  beforeEach(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "lor-native-"));
    fixture = await nativeFixture(dir);
    env.LOR_CHANNEL_T3_NATIVE_BASE_DIR = dir;
    env.LOR_CHANNEL_T3_NATIVE_URL = fixture.endpoint;
    env.LOR_CHANNEL_T3_MCP_URL = "";
    env.LOR_CHANNEL_T3_MCP_TOKEN_FILE = "";
    env.LOR_T3_BIN = fixture.bin;
    env.LOR_CHANNEL_THREAD = "fictional-existing-thread";
    env.LOR_CHANNEL_DIR = path.join(dir, "media");
    env.LOR_CHANNEL_KEY = "";
  });
  afterEach(async () => {
    Object.assign(env, original);
    await fixture?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("recovers after SIGKILL following acceptance with a different bearer and advances one observation/cursor", async () => {
    const child = spawn(process.execPath, ["--import", "tsx", "scripts/whatsapp-native-probe.ts", "--synthetic", message().id, message().text!.body], {
      stdio: "ignore", timeout: 10_000, killSignal: "SIGKILL",
      env: { ...process.env, LOR_ENV_FILE: "/dev/null", LOR_NO_JOBS: "1", LOR_CHANNEL_KEY: "", LOR_CHANNEL_THREAD: env.LOR_CHANNEL_THREAD,
        LOR_T3_BIN: fixture.bin, LOR_CHANNEL_T3_NATIVE_BASE_DIR: dir, LOR_CHANNEL_T3_NATIVE_URL: fixture.endpoint,
        LOR_CHANNEL_T3_MCP_URL: "", LOR_CHANNEL_T3_MCP_TOKEN_FILE: "" },
    });
    fixture.state.onAccepted = () => child.kill("SIGKILL");
    const exited = new Promise<void>((resolve, reject) => {
      child.on("error", reject);
      child.on("exit", (_code, signal) => signal === "SIGKILL" ? resolve() : reject(Error("probe exited before intentional crash")));
    });
    await exited;
    fixture.state.onAccepted = undefined;
    await pending();
    expect(fixture.state.accepted).toBe(1);
    expect(await run()).toBe(1);
    expect(fixture.state.accepted).toBe(1);
    expect(fixture.state.calls[0]).toEqual(fixture.state.calls[1]);
    expect(fixture.state.tokens[0]).not.toBe(fixture.state.tokens[1]);
    expect(fixture.state.pendingQuestion).toBe("fictional-pending-question");
    const rows = await sql`SELECT payload FROM observation WHERE device = 'whatsapp'`;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.payload.t3).toEqual({ transport: "native", sequence: 1, commandId: fixture.state.calls[0]!.commandId,
      messageId: fixture.state.calls[0]!.messageId, threadId: env.LOR_CHANNEL_THREAD });
    expect(rows[0]?.payload.t3).not.toHaveProperty("runId");
    expect(await attempts()).toHaveLength(0);
    expect((await sql`SELECT token FROM sync_cursor WHERE name = 'channel_offset'`)[0]?.token).toBe("9");
    expect(await run()).toBe(0);
    expect(fixture.cliCalls().filter(args => args[2] === "issue")).toHaveLength(2);
    expect(fixture.cliCalls().at(-1)?.slice(0, 3)).toEqual(["auth", "session", "revoke"]);
  }, 15_000);

  it("freezes command bytes, media and context before issuance; replays unchanged after a lost reply", async () => {
    const m: InboundMessage = { ...message(), text: undefined, type: "image", image: { id: "fictional-image", mime_type: "image/png", caption: "original fictional caption" } };
    let downloads = 0;
    const p = { ...port(m), download: async () => { downloads++; return new Uint8Array([1, 2, 3]); } };
    fixture.state.drop = true;
    fixture.state.onTicket = () => { expect(readFileSync(path.join(dir, "cli.jsonl"), "utf8")).not.toContain("fictional-bearer"); };
    await expect(pollOnce(sql, p, forbidden)).rejects.toThrow("unconfirmed");
    await pending();
    const saved = (await attempts())[0]!.token;
    expect(JSON.parse(saved).command).toBe(JSON.stringify(fixture.state.calls[0]));
    for (const secret of ["fictional-bearer", "fictional-ticket", "fictional-session"]) expect(saved).not.toContain(secret);
    await postInbox(sql, { text: "context arriving later", thread: "fictional-other-thread" });
    env.LOR_TZ = "UTC";
    fixture.state.drop = false;
    const changed = { ...p, updates: async () => ({ messages: [{ ...m, image: { ...m.image!, caption: "changed caption" } }], nextOffset: 9 }) };
    expect(await pollOnce(sql, changed, forbidden)).toBe(1);
    expect(downloads).toBe(1);
    expect(fixture.state.calls[1]).toEqual(fixture.state.calls[0]);
    expect(fixture.state.calls[1]!.text).not.toContain("context arriving later");
    expect((await sql`SELECT payload FROM observation WHERE device = 'whatsapp'`)[0]?.payload.text).toBe("original fictional caption");
    expect(fixture.state.accepted).toBe(1);
    for (const call of fixture.cliCalls()) {
      expect(call.slice(-2)).toEqual(["--base-dir", dir]);
      expect(call.join(" ")).not.toMatch(/fictional-bearer|fictional-ticket/);
    }
    expect(fixture.cliCalls()[0]).toEqual(["auth", "session", "issue", "--scope", "orchestration:operate", "--ttl", "2m", "--json", "--base-dir", dir]);
  });

  it.each(["store-missing", "store-replaced", "environment", "runtime-origin", "runtime-pid", "thread", "base", "executable", "disabled", "partial", "mixed", "MCP"])("holds an uncertain native attempt when %s changes", async change => {
    fixture.state.drop = true;
    await expect(run()).rejects.toThrow();
    const saved = await attempts();
    const calls = fixture.cliCalls().length;
    const requests = fixture.state.requests;
    const store = path.join(dir, "userdata/statev2.sqlite");
    if (change === "store-missing") rmSync(store);
    if (change === "store-replaced") { renameSync(store, store + ".old"); writeFileSync(store, "fictional replacement"); }
    if (change === "environment") writeFileSync(path.join(dir, "userdata/environment-id"), "another-fictional-environment");
    if (change === "runtime-origin") writeFileSync(path.join(dir, "userdata/server-runtime.json"), JSON.stringify({ ...fixture.runtime, origin: "http://127.0.0.1:1" }));
    if (change === "runtime-pid") writeFileSync(path.join(dir, "userdata/server-runtime.json"), JSON.stringify({ ...fixture.runtime, pid: 2147483647 }));
    if (change === "thread") env.LOR_CHANNEL_THREAD = "another-fictional-thread";
    if (change === "base") env.LOR_CHANNEL_T3_NATIVE_BASE_DIR = path.join(dir, "missing");
    if (change === "executable") { renameSync(fixture.bin, fixture.bin + ".old"); writeFileSync(fixture.bin, "#!/bin/false", { mode: 0o700 }); }
    if (change === "disabled" || change === "MCP") { env.LOR_CHANNEL_T3_NATIVE_URL = ""; env.LOR_CHANNEL_T3_NATIVE_BASE_DIR = ""; }
    if (change === "partial") env.LOR_CHANNEL_T3_NATIVE_URL = "";
    if (change === "mixed" || change === "MCP") {
      env.LOR_CHANNEL_T3_MCP_URL = "http://127.0.0.1:1/mcp";
      env.LOR_CHANNEL_T3_MCP_TOKEN_FILE = path.join(dir, "fictional-oauth");
      writeFileSync(env.LOR_CHANNEL_T3_MCP_TOKEN_FILE, "fictional-oauth-access-token-private-000", { mode: 0o600 });
    }
    await expect(run()).rejects.toThrow();
    expect(await attempts()).toEqual(saved);
    expect(fixture.cliCalls()).toHaveLength(calls);
    expect(fixture.state.requests).toBe(requests);
    await pending();
  });

  it.each(["invalid", "malformed", "wrongId", "expired", "redirect", "refuse"] as const)("retains the same command after %s and retries with fresh authorization", async problem => {
    fixture.state[problem] = true;
    const error = await run().catch(e => e) as Error;
    expect(error).toBeInstanceOf(Error);
    for (const secret of [dir, fixture.endpoint, "fictional-private", "fictional-bearer", "fictional-ticket", message().text!.body]) expect(error.message).not.toContain(secret);
    await pending();
    const saved = JSON.parse((await attempts())[0]!.token);
    fixture.state[problem] = false;
    expect(await run()).toBe(1);
    expect(fixture.state.accepted).toBe(1);
    expect(JSON.stringify(fixture.state.calls.at(-1))).toBe(saved.command);
    expect(fixture.cliCalls().filter(args => args[2] === "revoke")).toHaveLength(2);
  });

  it("holds when the store changes between authorization and dispatch", async () => {
    fixture.state.onTicket = () => {
      renameSync(path.join(dir, "userdata/statev2.sqlite"), path.join(dir, "old-store"));
      writeFileSync(path.join(dir, "userdata/statev2.sqlite"), "new fictional store");
    };
    await expect(run()).rejects.toThrow();
    expect(fixture.state.calls).toHaveLength(0);
    await pending();
  });

  it("recovers the original acceptance after a local observation write fails and the runtime restarts", async () => {
    await sql.unsafe(`CREATE FUNCTION fictional_refuse_channel() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.device = 'whatsapp' THEN RAISE EXCEPTION 'fictional write refusal'; END IF; RETURN NEW; END $$`);
    await sql.unsafe(`CREATE TRIGGER fictional_refuse_channel BEFORE INSERT ON observation FOR EACH ROW EXECUTE FUNCTION fictional_refuse_channel()`);
    try {
      await expect(run()).rejects.toThrow("fictional write refusal");
      await pending();
      expect(fixture.state.accepted).toBe(1);
    } finally {
      await sql.unsafe(`DROP TRIGGER fictional_refuse_channel ON observation`);
      await sql.unsafe(`DROP FUNCTION fictional_refuse_channel()`);
    }
    writeFileSync(path.join(dir, "userdata/server-runtime.json"), JSON.stringify({ ...fixture.runtime, ownerId: "fictional-restarted-owner", startedAt: new Date().toISOString() }));
    expect(await run()).toBe(1);
    expect(fixture.state.calls[0]).toEqual(fixture.state.calls[1]);
    expect(fixture.state.accepted).toBe(1);
    expect(fixture.state.tokens[0]).not.toBe(fixture.state.tokens[1]);
    expect(await attempts()).toHaveLength(0);
  });

  it("retains preparation and redacts a CLI failure before any endpoint request", async () => {
    fixture.grant({ fail: true });
    const error = await run().catch(e => e) as Error;
    expect(error.message).toContain("CLI failed");
    expect(error.message).not.toContain("fictional-secret-stderr");
    expect(error.message).not.toContain(dir);
    expect(fixture.state.requests).toBe(0);
    await pending();
    fixture.grant({});
    expect(await run()).toBe(1);
    expect(fixture.state.accepted).toBe(1);
  });

  it("serializes independent receivers, blocks an in-flight downgrade and keeps distinct identical messages distinct", async () => {
    let downgraded: Promise<unknown> | undefined;
    fixture.state.onAccepted = () => {
      env.LOR_CHANNEL_T3_NATIVE_URL = "";
      env.LOR_CHANNEL_T3_NATIVE_BASE_DIR = "";
      downgraded = receive(sql, port(), forbidden, message()).catch(e => e);
    };
    fixture.state.drop = true;
    await expect(run()).rejects.toThrow();
    expect(await downgraded).toMatchObject({ code: "channel-recovery" });
    fixture.state.onAccepted = undefined;
    fixture.state.drop = false;
    env.LOR_CHANNEL_T3_NATIVE_URL = fixture.endpoint;
    env.LOR_CHANNEL_T3_NATIVE_BASE_DIR = dir;
    expect((await Promise.all([receive(sql, port(), forbidden, message()), receive(sql, port(), forbidden, message())])).sort()).toEqual([false, true]);
    const other = message("wamid.synthetic.other");
    expect(await receive(sql, port(other), forbidden, other)).toBe(true);
    expect(fixture.state.accepted).toBe(2);
    expect(fixture.state.calls.at(-1)!.text).toBe(fixture.state.calls[0]!.text);
    expect(fixture.state.calls.at(-1)!.commandId).not.toBe(fixture.state.calls[0]!.commandId);
  });

  it("does not reinterpret held MCP records or corrupt/change saved command keys", async () => {
    fixture.state.drop = true;
    await expect(run()).rejects.toThrow();
    const saved = (await attempts())[0]!.token;
    for (const raw of [null, "", "{fictional-corruption", JSON.stringify({ version: 1, binding: {}, call: {} }), saved.replace("lor-whatsapp:", "changed-key:")]) {
      await sql`UPDATE sync_cursor SET token = ${raw} WHERE name LIKE 'channel_t3_attempt:%'`;
      const before = fixture.cliCalls().length;
      await expect(run()).rejects.toMatchObject({ code: "channel-recovery" });
      expect(fixture.cliCalls()).toHaveLength(before);
      expect((await attempts())[0]?.token).toBe(raw);
    }
  });

  it.each([null, ""])("holds empty recovery state during ordinary CLI or MCP reversal (%s)", async raw => {
    fixture.state.drop = true;
    await expect(run()).rejects.toThrow();
    await sql`UPDATE sync_cursor SET token = ${raw} WHERE name LIKE 'channel_t3_attempt:%'`;
    env.LOR_CHANNEL_T3_NATIVE_BASE_DIR = "";
    env.LOR_CHANNEL_T3_NATIVE_URL = "";
    await expect(run()).rejects.toMatchObject({ code: "channel-recovery" });
    env.LOR_CHANNEL_T3_MCP_URL = "http://127.0.0.1:1/mcp";
    env.LOR_CHANNEL_T3_MCP_TOKEN_FILE = path.join(dir, "fictional-oauth");
    writeFileSync(env.LOR_CHANNEL_T3_MCP_TOKEN_FILE, "fictional-oauth-access-token-private-000", { mode: 0o600 });
    await expect(run()).rejects.toMatchObject({ code: "channel-recovery" });
    expect((await attempts())[0]?.token).toBe(raw);
  });

  it("keeps completed legacy observations and ordinary app replies, and permits reversal after draining", async () => {
    expect(await run()).toBe(1);
    const before = await sql`SELECT * FROM observation WHERE device = 'whatsapp'`;
    env.LOR_CHANNEL_T3_NATIVE_URL = "";
    env.LOR_CHANNEL_T3_NATIVE_BASE_DIR = "";
    expect(await run()).toBe(0);
    expect(await sql`SELECT * FROM observation WHERE device = 'whatsapp'`).toEqual(before);
    let legacy = 0;
    const other = message("wamid.synthetic.after-reversal");
    expect(await receive(sql, port(other), async () => { legacy++; }, other)).toBe(true);
    await replyInbox(sql, "fictional app reply", null, async () => { legacy++; });
    expect(legacy).toBe(2);
    expect(fixture.state.calls).toHaveLength(1);
  });

  it.each([{ scopes: ["orchestration:operate", "orchestration:read"] }, { method: "dpop-access-token" }, { expiresAt: "2000-01-01T00:00:00Z" }, { token: "invalid" }, { expiresAt: "2099-01-01T00:00:00Z" }])("rejects an unexpected grant %j and revokes its session", async grant => {
    fixture.grant(grant);
    await expect(run()).rejects.toThrow("unexpected CLI grant");
    expect(fixture.state.requests).toBe(0);
    expect(fixture.cliCalls().at(-1)?.[2]).toBe("revoke");
    await pending();
  });

  it("accepts T3's group-writable environment ID only under the private directories", async () => {
    const data = path.join(dir, "userdata");
    const id = path.join(data, "environment-id");
    chmodSync(id, 0o664);
    expect(native().binding.environment).toBe("fictional-environment");
    for (const [file, mode] of [[dir, 0o700], [data, 0o700], [fixture.bin, 0o700],
      [path.join(data, "statev2.sqlite"), 0o600], [path.join(data, "server-runtime.json"), 0o600]] as const) {
      chmodSync(file, mode | 0o020);
      expect(native).toThrow();
      chmodSync(file, mode);
    }
    chmodSync(fixture.bin, 0o600);
    expect(native).toThrow();
    chmodSync(fixture.bin, 0o700);
    chmodSync(id, 0o666);
    expect(native).toThrow();
    expect(fixture.cliCalls()).toHaveLength(0);
    chmodSync(id, 0o664);
    await run();
    expect(fixture.state.accepted).toBe(1);
  });

  it("configuration inspection never invokes the CLI and rejects unsafe files/targets", () => {
    native(); native();
    expect(fixture.cliCalls()).toHaveLength(0);
    for (const url of ["http://localhost:123", "http://127.0.0.1", "http://127.0.0.1:123/", "http://127.0.0.1:123?x=y", "http://user@127.0.0.1:123", "https://127.0.0.1:123", "http://example.com:123"]) expect(() => nativeOrigin(url)).toThrow();
    expect(nativeOrigin("http://[::1]:123")).toBe("http://[::1]:123");
    expect(nativeOrigin("http://127.0.0.1:80")).toBe("http://127.0.0.1:80");
    chmodSync(path.join(dir, "userdata"), 0o755);
    expect(native).toThrow("private");
    chmodSync(path.join(dir, "userdata"), 0o700);
    const store = path.join(dir, "userdata/statev2.sqlite");
    renameSync(store, store + ".old"); symlinkSync(store + ".old", store);
    expect(native).toThrow();
    expect(fixture.cliCalls()).toHaveLength(0);
  });
});
