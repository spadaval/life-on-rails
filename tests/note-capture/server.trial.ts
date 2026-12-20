import { spawn } from "node:child_process";
import { chmod, cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { sql, connect, type Sql } from "../../src/db/client.js";
import { captureNote } from "../../src/server/noteCapture.js";
import { noteDigest, noteErrors, type NoteReceipt, type NoteSave } from "../../src/server/noteProtocol.js";
import { tailscaleGate, cloudflareGate } from "../../src/server/access.js";
import { registerPageWriter, type PageWriter } from "../../src/server/memory/client.js";
import { readPage, updatePage } from "../../src/server/memory/pages.js";
import { id, seedPages, seedSubjects, snapshot, urls } from "../remaining-wiki/remaining-wiki.fixture.js";

let source: Sql, target: Sql, independent: Sql;
type Handler = (c: { request: Request }) => Promise<Response>;
let handlers: Record<string, Handler>;
const inboxId = id(108), operation = id(300);
const headers = { "Content-Type": "application/json", "Tailscale-User-Login": "fictional-owner" };
const gate = tailscaleGate("fictional-owner");
async function call(body: unknown, options: { method?: string; url?: string; headers?: Record<string, string>; raw?: boolean } = {}) {
  const method = options.method ?? "POST";
  const request = new Request(`http://127.0.0.1${options.url ?? "/device/notes/v1"}`, {
    method, headers: options.headers ?? headers,
    ...(!["GET", "HEAD"].includes(method) ? { body: options.raw ? String(body) : JSON.stringify(body) } : {}),
  });
  const response = await gate(request, () => handlers[method]!({ request }));
  if (!options.url || options.url.startsWith("/device/notes"))
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  return { status: response.status, body: await response.json() };
}
const checkBody = (op = operation) => ({ protocol: 1, action: "check", operation_id: op });
async function saveBody(op = operation, text = "Fictional submitted Note\r\n雪, café, 🛤️") {
  const checked = await call(checkBody(op));
  expect(checked.status).toBe(200);
  return { protocol: 1, action: "save", operation_id: op, inbox_id: checked.body.inbox_id,
    instance_id: checked.body.instance_id, text, device: "fictional-phone" } as NoteSave;
}
const receipts = () => sql`SELECT * FROM note_receipt ORDER BY operation_id`;
async function state() { return { pages: await snapshot(sql), receipts: await receipts() }; }
async function applyMigrations(url: string, folder = "drizzle") {
  // Drizzle installs its own JSON serializers; keep them off direct-SQL test pools.
  const db = connect(url, 1);
  try { await migrate(drizzle(db), { migrationsFolder: folder }); } finally { await db.end(); }
}
async function empty(db: Sql) {
  const tables = await db`SELECT tablename FROM pg_tables WHERE schemaname='public'`;
  if (tables.length) await db.unsafe(`TRUNCATE ${tables.map(t => '"' + t.tablename + '"').join(',')}`);
}
async function processCall(body: unknown, args: string[] = []) {
  return new Promise<{ status: number; body: any }>((resolve, reject) => {
    const child = spawn(process.execPath, ["--import", import.meta.resolve("tsx"), "tests/note-capture/process.ts", ...args], {
      env: { ...process.env, FORCE_COLOR: undefined }, stdio: ["pipe", "pipe", "pipe"], timeout: 5000,
    });
    let out = "", error = "";
    child.stdout.on("data", b => { out += b; }); child.stderr.on("data", b => { error += b; });
    child.once("error", reject);
    child.once("close", (code, signal) => {
      if (code !== 0 || error) reject(new Error(`fixture process failed: ${signal ?? code} ${error}`));
      else { try { resolve(JSON.parse(out)); } catch (err) { reject(err); } }
    });
    child.stdin.end(JSON.stringify(body));
  });
}

beforeAll(async () => {
  // Do not accept an ambient test DB. This harness requires the new cluster's private root.
  const root = process.env.LOR_NOTE_FIXTURE_ROOT!;
  expect(root).toMatch(/^\/tmp\/lor-note-fixture\.[A-Za-z0-9]+$/);
  expect(process.env.HOME).toBe(path.join(root, "home"));
  expect(process.env.PGHOST).toBe(path.join(root, "socket"));
  expect(process.env.LOR_ENV_FILE).toBe("/dev/null");
  expect(process.env.LOR_NO_JOBS).toBe("1"); expect(process.env.LOR_TEST_SKIP_BOOT).toBe("1");
  for (const [name, url] of Object.entries(urls)) {
    const u = new URL(url);
    expect(u.pathname).toBe(`/fictional_note_${name}_test`);
    expect(u.searchParams.get("host")).toBe(process.env.PGHOST);
    expect(u.hostname).toBe(""); expect(u.username).toBe("");
  }
  expect(process.env.DATABASE_URL).toBe(urls.backup);
  source = connect(urls.source); target = connect(urls.target); independent = connect(urls.backup);
  const [settings] = await sql`SELECT current_setting('listen_addresses') AS listen, current_user AS role,
    current_setting('server_version_num')::int AS version`;
  expect(settings).toMatchObject({ listen: "", role: "fictional_fixture" });
  expect(settings!.version).toBeGreaterThanOrEqual(180000);
  // Fresh migration. No production seed or data.
  for (const url of [urls.backup, urls.target]) await applyMigrations(url);
  // A previously populated database, with real migration bookkeeping up to 0020.
  const old = await mkdtemp(path.join(root, "old-migrations-"));
  await chmod(old, 0o700);
  try {
    await cp("drizzle", old, { recursive: true });
    const journal = JSON.parse(await readFile(path.join(old, "meta/_journal.json"), "utf8"));
    journal.entries.pop();
    await writeFile(path.join(old, "meta/_journal.json"), JSON.stringify(journal));
    await rm(path.join(old, "0021_note_receipt.sql"));
    await applyMigrations(urls.source, old);
    await seedSubjects(source); await seedPages(source);
    const before = await snapshot(source);
    await applyMigrations(urls.source);
    expect(await snapshot(source)).toEqual(before);
    expect(await source`SELECT * FROM note_receipt`).toEqual([]);
    expect(await source`SELECT 1 FROM pg_constraint WHERE conrelid='note_receipt'::regclass AND contype='f'`).toEqual([]);
    await applyMigrations(urls.source);
    expect(await snapshot(source)).toEqual(before);
  } finally { await rm(old, { recursive: true }); }
  const { Route } = await import("../../src/routes/device/$.js");
  handlers = (Route.options as unknown as { server: { handlers: Record<string, Handler> } }).server.handlers;
});
beforeEach(async () => {
  vi.stubGlobal("fetch", () => { throw new Error("network disabled in Note fixture"); });
  await empty(sql); await seedSubjects(sql); await seedPages(sql);
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => { await Promise.all([sql.end(), source?.end(), target?.end(), independent?.end()]); });

it("pins the old duplicate against remaining-wiki fictional history through the gated route", async () => {
  const request = { kind: "note", text: "Fictional uncertain note", device: "fictional-phone" };
  for (let version = 8; version <= 9; version++) {
    const response = await call(request, { url: "/device/capture" });
    expect(response).toEqual({ status: 201, body: { slug: "inbox", version } });
  }
  const s = await snapshot(sql), inbox = s.pages.find(p => p.slug === "inbox")!;
  expect(inbox.body.match(/Fictional uncertain note/g)).toHaveLength(2);
  expect(s.versions.filter(v => v.page_id === inboxId).map(v => v.version)).toEqual([1, 7, 8, 9]);
  expect(await receipts()).toEqual([]);
});

it("authenticates, validates and refuses all alternate routes/actions/methods without a write or unsafe error", async () => {
  const body = await saveBody(), before = await state();
  for (const method of ["GET", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"])
    expect((await call(body, { method })).status).toBe(405);
  for (const url of ["/device/notes", "/device/notes/v2", "/device/notes/v1/", "/device/notes/v1/extra"])
    expect((await call(body, { url })).status).toBe(404);
  expect((await call(body, { url: "/device/notes/v1?text=fictional" })).status).toBe(400);
  for (const patch of [{ action: "task" }, { protocol: 2 }, { extra: true }, { text: " leading" }, { text: "bad\0text" },
    { text: "bad\uD800" }, { device: "Changed Identity" }, { operation_id: "bad" }, { text: "x".repeat(8001) }])
    expect((await call({ ...body, ...patch })).body).toEqual({ error: { code: "bad-input", message: noteErrors["bad-input"][1] } });
  expect((await call('{"text":"Fictional private words",', { raw: true })).body).toEqual({ error: { code: "bad-input", message: noteErrors["bad-input"][1] } });
  for (const h of [{}, { ...headers, "Sec-Fetch-Site": "cross-site" }, { ...headers, "Content-Type": "text/plain" }])
    expect((await call(body, { headers: h })).status).toBe(403);
  expect(await state()).toEqual(before);
  const cfRequest = new Request("http://127.0.0.1/device/notes/v1", { method: "POST", headers, body: JSON.stringify(body) });
  let reached = false;
  const denied = await cloudflareGate({ verify: async () => null, owner: "fictional-owner", serviceId: "fictional-service" })(cfRequest, () => { reached = true; return Response.json({}); });
  expect(denied.status).toBe(403); expect(denied.headers.get("Cache-Control")).toBe("no-store"); expect(reached).toBe(false);
  const serviceRequest = new Request("http://127.0.0.1/device/notes/v1", { method: "POST",
    headers: { ...headers, "Cf-Access-Jwt-Assertion": "fictional-test-proof" }, body: JSON.stringify(body) });
  const allowed = await cloudflareGate({ verify: async () => ({ common_name: "fictional-service" }), owner: "fictional-owner", serviceId: "fictional-service" })(
    serviceRequest, () => handlers.POST!({ request: serviceRequest }));
  expect(allowed.status).toBe(200);
  const accepted = (await allowed.json()).receipt;
  expect(accepted.request_digest).toBe(noteDigest(body));
  expect((await state()).pages.versions).toHaveLength(before.pages.versions.length + 1);
});

it("serializes the same operation across independent pools and preserves the exact body and provenance", async () => {
  const body = await saveBody(), original = (await readPage(sql, "inbox")).body;
  const responses = await Promise.all([captureNote(sql, body), captureNote(independent, body), captureNote(independent, body)]);
  expect(responses[0]).toEqual(responses[1]); expect(responses[1]).toEqual(responses[2]);
  expect(responses[0]).toEqual({ protocol: 1, receipt: { operation_id: operation, inbox_id: inboxId,
    request_digest: noteDigest(body), accepted_version: 8, accepted_at: expect.any(String) } });
  const s = await snapshot(sql);
  expect(s.pages.find(p => p.id === inboxId)?.body).toBe(`${original.replace(/\n*$/, "")}\n\n${body.text}\n`);
  expect(s.versions.filter(v => v.page_id === inboxId).map(v => v.version)).toEqual([1, 7, 8]);
  expect(s.versions.find(v => v.page_id === inboxId && v.version === 8)).toMatchObject({ via: "ui", source_ref: body.device });
  expect(await receipts()).toHaveLength(1);
  const saved = await state();
  for (const patch of [{ text: body.text + "!" }, { device: "other-fictional-phone" }, { inbox_id: id(999) }])
    expect((await call({ ...body, ...patch })).body.error.code).toBe("operation-conflict");
  expect(await state()).toEqual(saved);
  expect((await call({ ...body, operation_id: id(301) })).status).toBe(200);
  expect((await readPage(sql, "inbox")).body.match(/Fictional submitted Note/g)).toHaveLength(2);
  expect(await receipts()).toHaveLength(2);
});

it("does not borrow a second connection to discover or select the inbox writer", async () => {
  const body = await saveBody(id(310));
  // The subprocess is killed after five seconds if discovery checks out another
  // connection while four are reserved and the fifth holds acceptance.
  expect((await processCall(body, ["--saturated-pool"])).status).toBe(200);
  // Even a broken installed group cannot make its coordinator select root inbox.
  await sql`CREATE SCHEMA lor_topic_writer`;
  try {
    expect((await processCall({ ...body, operation_id: id(311) }, ["--saturated-pool", "--installed-coordinator"])).status).toBe(200);
  } finally { await sql`DROP SCHEMA lor_topic_writer`; }
  expect(await receipts()).toHaveLength(2);
});

it("drops a reply, starts fresh server processes and recovers the original receipt after amendments and replacement", async () => {
  const body = await saveBody();
  await call(body); // Commit, deliberately discard the reply.
  const accepted = (await call(checkBody())).body.receipt as NoteReceipt;
  // Two UI body edits amend away version 8. The receipt is independent of history.
  await updatePage(sql, { slug: "inbox", base: 8, body: "Fictional edited inbox", via: "ui" });
  await updatePage(sql, { slug: "inbox", base: 9, body: "Fictional newer edit", via: "ui" });
  expect(await sql`SELECT 1 FROM page_version WHERE page_id=${inboxId} AND version=8`).toEqual([]);
  await updatePage(sql, { slug: "inbox", append: "Later fictional append", via: "agent" });
  const before = await state();
  const checked = await processCall(checkBody());
  expect(checked.body.instance_id).not.toBe(body.instance_id);
  expect(checked.body.receipt).toEqual(accepted);
  expect(await processCall(body)).toEqual({ status: 200, body: { protocol: 1, receipt: accepted } });
  expect((await processCall({ ...body, operation_id: id(302) })).body.error.code).toBe("instance-changed");
  expect(await state()).toEqual(before);
  await sql`DELETE FROM page_version WHERE page_id=${inboxId}`;
  await sql`DELETE FROM page WHERE id=${inboxId}`;
  expect((await call(checkBody())).body).toMatchObject({ inbox_id: null, receipt: accepted });
  expect((await call(body)).body.receipt).toEqual(accepted);
  expect(await receipts()).toHaveLength(1);
  await sql`INSERT INTO page (id,slug,title,body,head_version) VALUES (${id(900)},'inbox','Replacement fictional inbox','Replacement',1)`;
  await sql`INSERT INTO page_version (page_id,version,title,body,via) VALUES (${id(900)},1,'Replacement fictional inbox','Replacement','seed')`;
  expect((await call(body)).body.receipt).toEqual(accepted);
  expect((await call({ ...body, operation_id: id(303) })).body.error.code).toBe("inbox-changed");
  expect((await readPage(sql, "inbox")).body).toBe("Replacement");
});

it("checks without opening a writer and returns accepted receipts even when a writer is selected or unavailable", async () => {
  const body = await saveBody();
  const accepted = (await call(body)).body.receipt;
  const writer: PageWriter = { select: vi.fn(async () => true), read: async () => { throw new Error("do not read selected writer"); },
    update: async () => { throw new Error("do not update selected writer"); } };
  const detach = registerPageWriter(sql, writer, ["inbox"]);
  try {
    expect((await call(checkBody())).body.receipt).toEqual(accepted);
    expect((await call(body)).body.receipt).toEqual(accepted);
    expect(writer.select).not.toHaveBeenCalled();
    expect((await call({ ...body, operation_id: id(304) })).body.error.code).toBe("writer-unavailable");
    vi.mocked(writer.select!).mockRejectedValueOnce(new Error("fictional SQL with secret words"));
    expect((await call({ ...body, operation_id: id(305) })).body.error.code).toBe("server-error");
    expect(await receipts()).toHaveLength(1);
  } finally { detach(); }
});

it.each(["page_version", "page", "note_receipt"])("rolls back append and receipt when %s fails, without exposing driver text", async table => {
  const body = await saveBody(), before = await state();
  const consoleError = vi.spyOn(console, "error");
  await sql.unsafe(`CREATE FUNCTION fictional_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    RAISE EXCEPTION 'fictional private words, token and SQL'; END $$`);
  await sql.unsafe(`CREATE TRIGGER fictional_failure BEFORE INSERT OR UPDATE ON ${table} FOR EACH ROW EXECUTE FUNCTION fictional_failure()`);
  try {
    expect(await call(body)).toEqual({ status: 500, body: { error: { code: "server-error", message: noteErrors["server-error"][1] } } });
    expect(await state()).toEqual(before);
    expect(consoleError).not.toHaveBeenCalled();
  } finally {
    consoleError.mockRestore();
    await sql.unsafe(`DROP TRIGGER fictional_failure ON ${table}`);
    await sql`DROP FUNCTION fictional_failure()`;
  }
  expect((await call(body)).status).toBe(200);
});

it("preserves the inbox and receipt boundary when an installed SQL guard has missing metadata", async () => {
  const body = await saveBody(), before = await state();
  await sql`CREATE SCHEMA lor_topic_writer`;
  await sql`CREATE FUNCTION lor_topic_writer.guard() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NOT (SELECT active FROM lor_topic_writer.control) THEN RETURN NEW; END IF; RETURN NEW; END $$`;
  await sql`CREATE TRIGGER lor_topic_guard BEFORE INSERT ON page_version FOR EACH ROW EXECUTE FUNCTION lor_topic_writer.guard()`;
  try {
    expect((await call(body)).body.error.code).toBe("writer-unavailable");
    expect(await state()).toEqual(before);
    expect((await call(checkBody())).body.receipt).toBeNull();
  } finally {
    await sql`DROP TRIGGER lor_topic_guard ON page_version`;
    await sql`DROP FUNCTION lor_topic_writer.guard()`;
    await sql`DROP SCHEMA lor_topic_writer`;
    const { closePageServing } = await import("../../src/server/memory/pageServing.js");
    await closePageServing();
  }
});

it("retains legacy Note, Task and HTTP Ask results without creating receipts", async () => {
  // Legacy capture is intentionally still a separate, non-idempotent contract.
  const legacy = async (kind: string, text: string) => {
    const response = await handlers.POST!({ request: new Request("http://127.0.0.1/device/capture", {
      method: "POST", headers, body: JSON.stringify({ kind, text, device: "fictional-phone", ignored: true }),
    }) });
    return { status: response.status, body: await response.json() };
  };
  expect(await legacy("note", "  Fictional legacy note  ")).toEqual({ status: 201, body: { slug: "inbox", version: 8 } });
  for (const kind of ["task", "ask"]) expect((await legacy(kind, `Fictional ${kind}`)).status).toBe(201);
  expect(await sql`SELECT title, assignee, queued_at IS NOT NULL AS queued FROM intent WHERE source_ref='fictional-phone' ORDER BY title`).toEqual([
    { title: "Fictional ask", assignee: "agent", queued: true }, { title: "Fictional task", assignee: "owner", queued: false },
  ]);
  expect(await receipts()).toEqual([]);
});
