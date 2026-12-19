import { spawn, spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { env } from "../../src/server/env.js";
import { pollOnce, postInbox, receive, replyInbox } from "../../src/server/channel/channel.js";
import type { ChannelPort, InboundMessage } from "../../src/server/channel/client.js";
import { localEndpoint, localMcp } from "../../src/server/channel/t3-mcp.js";
import { stableId } from "../../src/server/observations.js";
import { FIXTURE_TOKEN, t3Fixture } from "../fixtures/t3-mcp.js";
import { dbDescribe } from "./helpers.js";

const original = { ...env };
let fixture: Awaited<ReturnType<typeof t3Fixture>>;
let dir: string;
const message = (id = "wamid.synthetic.one", body = "synthetic message"): InboundMessage => ({ id, from: "fixture-user", timestamp: "1793000000", type: "text", text: { body } });
const forbidden = async (): Promise<never> => { throw new Error("unexpected outbound operation"); };
const port = (m: InboundMessage): ChannelPort => ({ updates: async () => ({ messages: [m], nextOffset: 9 }), markRead: async () => {}, send: forbidden, download: forbidden, upload: forbidden });
const attempts = () => sql<{ token: string }[]>`SELECT token FROM sync_cursor WHERE name LIKE 'channel_t3_attempt:%'`;

dbDescribe("authenticated inbound WhatsApp MCP", () => {
  beforeEach(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "lor-mcp-"));
    fixture = await t3Fixture();
    env.LOR_CHANNEL_T3_MCP_URL = fixture.endpoint;
    env.LOR_CHANNEL_T3_MCP_TOKEN_FILE = path.join(dir, "oauth-token");
    env.LOR_CHANNEL_THREAD = "synthetic-thread";
    env.LOR_CHANNEL_DIR = path.join(dir, "media");
    env.LOR_CHANNEL_KEY = "";
    writeFileSync(env.LOR_CHANNEL_T3_MCP_TOKEN_FILE, FIXTURE_TOKEN, { mode: 0o600 });
  });
  afterEach(async () => {
    Object.assign(env, original);
    await fixture?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("recovers an acceptance after an actual process death, using a fresh protocol session", async () => {
    const child = spawn(process.execPath, ["--import", "tsx", "scripts/whatsapp-mcp-probe.ts", "--synthetic", "wamid.synthetic.crash", "synthetic crash test"], {
      cwd: process.cwd(), stdio: "ignore", timeout: 10_000, killSignal: "SIGKILL",
      env: { ...process.env, LOR_ENV_FILE: "/dev/null", LOR_NO_JOBS: "1", LOR_CHANNEL_KEY: "", LOR_CHANNEL_THREAD: env.LOR_CHANNEL_THREAD,
        LOR_CHANNEL_T3_MCP_URL: fixture.endpoint, LOR_CHANNEL_T3_MCP_TOKEN_FILE: env.LOR_CHANNEL_T3_MCP_TOKEN_FILE },
    });
    fixture.state.onAccepted = () => { child.kill("SIGKILL"); };
    const exit = await new Promise<string | null>((resolve, reject) => {
      child.on("error", reject);
      child.on("exit", (code, signal) => code === null ? resolve(signal) : reject(new Error(`probe exited before crash: ${code}`)));
    });
    expect(exit).toBe("SIGKILL");
    fixture.state.onAccepted = undefined;
    expect(fixture.state.accepted).toBe(1);
    expect(await attempts()).toHaveLength(1);
    expect(await sql`SELECT 1 FROM observation WHERE source = 'channel'`).toHaveLength(0);
    expect(await sql`SELECT 1 FROM sync_cursor WHERE name = 'channel_offset'`).toHaveLength(0);
    expect(await pollOnce(sql, port(message("wamid.synthetic.crash", "synthetic crash test")), forbidden)).toBe(1);
    expect(fixture.state.calls).toHaveLength(2);
    expect(fixture.state.calls[0]).toEqual(fixture.state.calls[1]);
    expect(fixture.state.accepted).toBe(1);
    expect(fixture.state.pendingQuestion).toBe("existing-question");
    expect(await attempts()).toHaveLength(0);
    const [observed] = await sql<{ payload: { t3: { messageId: string; runId: string } } }[]>`SELECT payload FROM observation WHERE source = 'channel'`;
    expect(observed?.payload.t3).toEqual({ messageId: "message-1", runId: "queued-run-1" });
    expect((await sql`SELECT token FROM sync_cursor WHERE name = 'channel_offset'`)[0]?.token).toBe("9");
    expect(await pollOnce(sql, port(message("wamid.synthetic.crash")), forbidden)).toBe(0);
    expect(fixture.state.calls).toHaveLength(2);
  }, 15_000);

  it("retains exact text, media and context after ambiguous acceptance, even when those inputs change", async () => {
    const m: InboundMessage = { ...message(), type: "image", text: undefined, image: { id: "fixture-image", mime_type: "image/png", caption: "original caption" } };
    let downloads = 0;
    const p = { ...port(m), download: async () => { downloads++; return new Uint8Array([1, 2, 3]); } };
    fixture.state.drop = true;
    await expect(pollOnce(sql, p, forbidden)).rejects.toThrow("delivery is unconfirmed");
    const [saved] = await attempts();
    expect(saved?.token).not.toContain(FIXTURE_TOKEN);
    await postInbox(sql, { text: "New context after acceptance", thread: "another-run" });
    env.LOR_TZ = "UTC";
    fixture.state.drop = false;
    expect(await pollOnce(sql, { ...p, updates: async () => ({ messages: [{ ...m, image: { ...m.image!, caption: "changed caption" } }], nextOffset: 9 }) }, forbidden)).toBe(1);
    expect(downloads).toBe(1);
    expect(fixture.state.calls[0]).toEqual(fixture.state.calls[1]);
    expect(fixture.state.calls[1]?.message).not.toContain("New context after acceptance");
    expect((await sql`SELECT payload FROM observation WHERE device = 'whatsapp'`)[0]?.payload.text).toBe("original caption");
    expect(fixture.state.accepted).toBe(1);
  });

  it.each(["endpoint", "credential", "thread", "disabled", "partial"])("holds an unconfirmed attempt when %s changes", async change => {
    fixture.state.drop = true;
    await expect(pollOnce(sql, port(message()), forbidden)).rejects.toThrow();
    const before = await attempts();
    const requests = fixture.state.requests;
    if (change === "endpoint") env.LOR_CHANNEL_T3_MCP_URL = "http://127.0.0.1:1/mcp";
    if (change === "credential") writeFileSync(env.LOR_CHANNEL_T3_MCP_TOKEN_FILE, `${FIXTURE_TOKEN}-rotated`);
    if (change === "thread") env.LOR_CHANNEL_THREAD = "changed-thread";
    if (change === "disabled") { env.LOR_CHANNEL_T3_MCP_URL = ""; env.LOR_CHANNEL_T3_MCP_TOKEN_FILE = ""; }
    if (change === "partial") env.LOR_CHANNEL_T3_MCP_TOKEN_FILE = "";
    await expect(pollOnce(sql, port(message()), forbidden)).rejects.toThrow();
    expect(fixture.state.requests).toBe(requests);
    expect(await attempts()).toEqual(before);
    expect(await sql`SELECT 1 FROM observation WHERE device = 'whatsapp'`).toHaveLength(0);
    expect(await sql`SELECT 1 FROM sync_cursor WHERE name = 'channel_offset'`).toHaveLength(0);
  });

  it("blocks a concurrent CLI downgrade while an MCP attempt is in flight", async () => {
    let legacyCalls = 0;
    let downgraded: Promise<unknown> | undefined;
    fixture.state.drop = true;
    fixture.state.onAccepted = () => {
      env.LOR_CHANNEL_T3_MCP_URL = "";
      env.LOR_CHANNEL_T3_MCP_TOKEN_FILE = "";
      downgraded = receive(sql, port(message()), async () => { legacyCalls++; }, message()).catch(error => error);
    };
    await expect(pollOnce(sql, port(message()), forbidden)).rejects.toThrow();
    expect(await downgraded).toMatchObject({ code: "channel-recovery" });
    expect(legacyCalls).toBe(0);
    expect(await attempts()).toHaveLength(1);
  });

  it("holds corrupt attempt state without echoing its contents or contacting T3", async () => {
    fixture.state.drop = true;
    await expect(pollOnce(sql, port(message()), forbidden)).rejects.toThrow();
    await sql`UPDATE sync_cursor SET token = '{private-corrupt-payload' WHERE name LIKE 'channel_t3_attempt:%'`;
    const requests = fixture.state.requests;
    await expect(pollOnce(sql, port(message()), forbidden)).rejects.toMatchObject({ code: "channel-recovery" });
    expect(fixture.state.requests).toBe(requests);
    expect((await attempts())[0]?.token).toBe("{private-corrupt-payload");
  });

  it.each(["sse", "json"] as const)("retries a refusal before acceptance with the same key (%s)", async format => {
    fixture.state.format = format;
    fixture.state.refuse = true;
    await expect(pollOnce(sql, port(message()), forbidden)).rejects.toThrow(/tool refused or failed.*delivery is unconfirmed/);
    expect(fixture.state.accepted).toBe(0);
    fixture.state.refuse = false;
    expect(await pollOnce(sql, port(message()), forbidden)).toBe(1);
    expect(fixture.state.accepted).toBe(1);
    expect(fixture.state.calls[0]).toEqual(fixture.state.calls[1]);
  });

  it("serializes concurrent receivers while distinct WhatsApp IDs with identical text enqueue twice", async () => {
    const m = message();
    expect((await Promise.all([receive(sql, port(m), forbidden, m), receive(sql, port(m), forbidden, m)])).sort()).toEqual([false, true]);
    expect(fixture.state.calls).toHaveLength(1);
    const another = message("wamid.synthetic.two");
    await receive(sql, port(another), forbidden, another);
    expect(fixture.state.accepted).toBe(2);
    expect(fixture.state.calls[0]?.message).toBe(fixture.state.calls[1]?.message);
    expect(fixture.state.calls[0]?.clientRequestId).not.toBe(fixture.state.calls[1]?.clientRequestId);
  });

  it("preserves existing observations and cursors and keeps app replies on their ordinary handoff", async () => {
    env.LOR_CHANNEL_T3_MCP_URL = "";
    env.LOR_CHANNEL_T3_MCP_TOKEN_FILE = "";
    let legacy = 0;
    await pollOnce(sql, port(message()), async () => { legacy++; });
    const observation = await sql`SELECT * FROM observation WHERE id = ${stableId("channel", message().id)}`;
    env.LOR_CHANNEL_T3_MCP_URL = fixture.endpoint;
    env.LOR_CHANNEL_T3_MCP_TOKEN_FILE = path.join(dir, "oauth-token");
    expect(await pollOnce(sql, port(message()), forbidden)).toBe(0);
    expect(legacy).toBe(1);
    expect(await sql`SELECT * FROM observation WHERE id = ${stableId("channel", message().id)}`).toEqual(observation);
    expect((await sql`SELECT token FROM sync_cursor WHERE name = 'channel_offset'`)[0]?.token).toBe("9");
    const handed: string[] = [];
    await replyInbox(sql, "ordinary app reply", null, async text => { handed.push(text); });
    expect(handed).toHaveLength(1);
    expect(fixture.state.calls).toHaveLength(0);
  });

  it("does not infer acceptance from a malformed receipt or follow a redirect", async () => {
    fixture.state.invalid = true;
    await expect(pollOnce(sql, port(message()), forbidden)).rejects.toThrow("missing acceptance receipt");
    expect(await attempts()).toHaveLength(1);
    expect(fixture.state.accepted).toBe(1);
    fixture.state.invalid = false;
    fixture.state.redirect = "http://127.0.0.1:1/credential-leak";
    await expect(pollOnce(sql, port(message()), forbidden)).rejects.toThrow();
    expect(fixture.state.calls).toHaveLength(1);
    fixture.state.redirect = "";
    await pollOnce(sql, port(message()), forbidden);
    expect(fixture.state.accepted).toBe(1);
  });

  it("distinguishes an expired credential without logging the bearer or an error body", async () => {
    const expired = FIXTURE_TOKEN + "-expired";
    writeFileSync(env.LOR_CHANNEL_T3_MCP_TOKEN_FILE, expired);
    const error = await pollOnce(sql, port(message()), forbidden).catch(e => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toMatch(/HTTP 401.*delivery is unconfirmed/);
    for (const secret of [expired, "sensitive body", dir, fixture.endpoint, message().text!.body]) {
      expect(error.message).not.toContain(secret);
    }
    expect(await attempts()).toHaveLength(1);
    expect(fixture.state.accepted).toBe(0);
  });

  it("accepts a missing env file but refuses an env file pointing to the credential", () => {
    // The env-file setting is fixed at module load. Keep both processes offline.
    const envPath = path.join(dir, "optional-env");
    const check = () => spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import { localMcp } from "./src/server/channel/t3-mcp.ts";
      try { localMcp("http://127.0.0.1:1/mcp", process.env.CREDENTIAL, "t"); }
      catch (error) { console.log(error.message); process.exitCode = 1; }
    `], { encoding: "utf8", env: { ...process.env, LOR_ENV_FILE: envPath, CREDENTIAL: env.LOR_CHANNEL_T3_MCP_TOKEN_FILE } });
    expect(check().status).toBe(0);
    symlinkSync(env.LOR_CHANNEL_T3_MCP_TOKEN_FILE, envPath);
    const refusal = check();
    expect(refusal.status).toBe(1);
    expect(refusal.stdout).toContain("the credential must have its own file");
    expect(refusal.stdout).not.toContain(dir);
  });

  it("requires a dedicated owned 0600 regular credential file and an explicit loopback endpoint", () => {
    for (const url of ["http://localhost:123/mcp", "https://127.0.0.1:123/mcp", "http://127.0.0.1/mcp", "http://127.0.0.1:123/mcp?token=x", "http://example.com:123/mcp"]) {
      expect(() => localEndpoint(url)).toThrow();
    }
    expect(localEndpoint("http://[::1]:123/mcp")).toBe("http://[::1]:123/mcp");
    expect(localEndpoint("http://127.0.0.1:80/mcp")).toBe("http://127.0.0.1:80/mcp");
    writeFileSync(env.LOR_CHANNEL_T3_MCP_TOKEN_FILE, "bad");
    expect(() => localMcp(fixture.endpoint, env.LOR_CHANNEL_T3_MCP_TOKEN_FILE, "t")).toThrow("invalid credential file");
    chmodSync(env.LOR_CHANNEL_T3_MCP_TOKEN_FILE, 0o644);
    expect(() => localMcp(fixture.endpoint, env.LOR_CHANNEL_T3_MCP_TOKEN_FILE, "t")).toThrow("private regular file");
    chmodSync(env.LOR_CHANNEL_T3_MCP_TOKEN_FILE, 0o600);
    const link = path.join(dir, "symlink");
    symlinkSync(env.LOR_CHANNEL_T3_MCP_TOKEN_FILE, link);
    expect(() => localMcp(fixture.endpoint, link, "t")).toThrow();
    expect(() => localMcp(fixture.endpoint, "/dev/null", "t")).toThrow();
  });
});
