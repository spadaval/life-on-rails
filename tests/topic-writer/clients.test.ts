import { execFile } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { sql } from "../../src/db/client.js";
import { env } from "../../src/server/env.js";
import { handleApi } from "../../src/server/api/v1.js";
import { closePageServing } from "../../src/server/memory/pageServing.js";
import { pageWriter, registerPageWriter } from "../../src/server/memory/client.js";
import { getChanges } from "../../src/server/memory/changes.js";
import { getContext } from "../../src/server/memory/context.js";
import { getNotes } from "../../src/server/memory/notes.js";
import { pageAuthors, pageHistory, readPage, revertPage, searchPages, setInDigest, takeBackVersion, updatePage, createPage } from "../../src/server/memory/pages.js";
import { search } from "../../src/server/memory/search.js";
import { bindTopicClients } from "../../scripts/topic-clients.js";
import { createTrialRepository, TopicWriter, type TrialOptions } from "../../scripts/topic-writer.js";
import { checkConnection, localDatabase } from "../../scripts/page-archive.js";
import { agent, checkedDatabase, clean, fixture, group, original, topic } from "./client-fixture.js";

const sourceUrl = process.env.LOR_TOPIC_SOURCE_URL ?? "", targetUrl = process.env.LOR_TOPIC_TARGET_URL ?? "";
let target: Awaited<ReturnType<typeof checkedDatabase>>, root: string, repository: string;
let handles: TopicWriter[] = [], detach: (() => void)[] = [];
const options = (extra: Partial<TrialOptions> = {}) => ({ databaseUrl: sourceUrl, repository, ...extra });
async function bind(writer: TopicWriter, db = sql, url = sourceUrl) {
  handles.push(writer); const client = await bindTopicClients(db, writer, url); detach.push(client.detach); return client;
}
async function api(method: string, suffix: string, body?: unknown) {
  const response = await handleApi(new Request("http://127.0.0.1:3983/api/v1" + suffix, {
    method, headers: { authorization: "Bearer fictional-client-token", "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }));
  return { status: response.status, data: await response.json() };
}
const put = (data: object) => api("PUT", "/pages/" + topic, { thread: "fictional-thread", ...data });
async function views(db = sql) {
  const changes = await getChanges(db, new Date("2025-01-01"));
  const context = await getContext(db);
  return {
    notes: await getNotes(db, { slug: topic, graph: true }),
    head: await readPage(db, topic), old: await readPage(db, topic, 1), history: await pageHistory(db, topic),
    authors: await pageAuthors(db, topic), local: await searchPages(db, "airship"),
    global: await search(db, { q: "airship", in: ["page"] }), changes: changes.results.filter((g) => g.kind === "page"),
    recent: context.recent_pages, digest: context.pages,
  };
}
beforeEach(async () => {
  if (process.env.DATABASE_URL !== sourceUrl || process.env.LOR_TEST_DATABASE_URL !== sourceUrl) throw new Error("explicit source database required");
  await sql.begin((tx) => checkConnection(tx, localDatabase(sourceUrl)));
  if (localDatabase(sourceUrl).database === localDatabase(targetUrl).database) throw new Error("distinct source and rebuild databases required");
  target = await checkedDatabase(targetUrl);
  await clean(sql); await clean(target); await fixture(sql); await fixture(target, false);
  root = await mkdtemp(path.join(tmpdir(), "lor-topic-clients-")); repository = path.join(root, "trial");
  await createTrialRepository(repository); env.LOR_AGENT_TOKEN = "fictional-client-token";
});
afterEach(async () => {
  await closePageServing();
  for (const stop of detach) stop(); detach = [];
  for (const writer of handles) await writer.close(); handles = [];
  await clean(sql); await clean(target); await target.end(); await rm(root, { recursive: true, force: true });
});

it("keeps real API, editor/history, searches, changes and context exact through switch, restart, rebuild and reversal", async () => {
  const before = await views();
  const client = await bind(await TopicWriter.enroll(options(), group));
  const { baseline } = await client.writer.status();
  expect(await views()).toEqual(before);
  const replacement = original.replace("Fictional lift", "Fictional golden lift");
  const saved = await put({ base: 4, body: replacement, operation_id: "replacement-1" });
  expect(saved).toMatchObject({ status: 200, data: { page: { version: 5, body: replacement, via: "agent", source_ref: agent.sourceRef } } });
  expect(await put({ base: 4, body: replacement, operation_id: "replacement-1" })).toMatchObject({ status: 409, data: { error: { code: "already-published", detail: { version: 5 } } } });
  expect(await put({ base: 4, body: "different", operation_id: "replacement-1" })).toMatchObject({ status: 409, data: { error: { code: "operation-id-reused" } } });
  expect(await put({ base: 4, body: "stale" })).toMatchObject({ status: 409, data: { error: { code: "stale-base", detail: { head_version: 5, head_body: replacement } } } });
  const edited = await views();
  expect(edited.head).toMatchObject({ version: 5, body: replacement });
  expect(edited.notes.page?.backlinks).toEqual([{ slug: "notes/outside", title: "Map" }]);
  expect(edited.notes.pages.find((p) => p.slug === topic)?.links).toEqual(["notes/outside"]);
  expect(edited.history.map((v) => v.version)).toEqual([5, 4, 1]);
  expect(edited.notes.page?.diff).toContain("golden");
  client.detach(); await client.writer.close();
  const restarted = await bind(await TopicWriter.open(options()));
  expect(await views()).toEqual(edited);
  restarted.detach(); await restarted.writer.close();
  const rebuilt = await bind(await TopicWriter.rebuild(options({ databaseUrl: targetUrl }), baseline!), target, targetUrl);
  expect(await views(target)).toEqual(edited);
  // Drain rebuilt clients before returning to the source copy.
  rebuilt.detach(); await rebuilt.writer.close();
  const final = await bind(await TopicWriter.open(options()));
  await final.writer.reverse(); final.detach();
  expect(await views()).toEqual(edited);
  await final.writer.teardown();
  expect((await put({ base: 5, append: "ordinary append" })).status).toBe(200);
  expect(await put({ append: "unsupported ID", operation_id: "off-1" })).toMatchObject({ status: 409, data: { error: { code: "operation-id-unsupported" } } });
});

it("routes UI amend, find, append receipts, revert and take-back without bypassing Git", async () => {
  const client = await bind(await TopicWriter.enroll(options(), group));
  const { writer } = client;
  await updatePage(sql, { slug: topic, base: 4, body: original + "Owner edit.\n", via: "ui" });
  await updatePage(sql, { slug: topic, base: 5, body: original + "Owner amended.\n", via: "ui" });
  expect((await pageHistory(sql, topic)).map((v) => v.version)).toEqual([6, 4, 1]);
  expect((await getChanges(sql, new Date("2025-01-01"))).results.find((g) => g.kind === "page")?.items.find((p) => p.id === topic)?.summary).toContain("v6");
  expect(await put({ append: "stable append" })).toMatchObject({ status: 409, data: { error: { code: "operation-id-required" } } });
  expect((await put({ append: "stable append", operation_id: "append-1" })).status).toBe(200);
  const find = await put({ base: 7, find: "Owner amended.", replace: "Owner revised.", operation_id: "find-1" });
  expect(find).toMatchObject({ status: 200, data: { page: { version: 8 } } });
  expect(await put({ append: "stable append", operation_id: "append-1" })).toMatchObject({ status: 409, data: { error: { code: "already-published", detail: { version: 7 } } } });
  await takeBackVersion(sql, topic, 8, { via: "ui" });
  expect((await readPage(sql, topic)).body).toContain("Owner amended.");
  await revertPage(sql, topic, 4, { via: "ui" });
  expect((await readPage(sql, topic)).body).toBe(original);
  const head = (await writer.status()).projected;
  expect((await put({ base: 10, body: "unsupported", in_digest: true })).status).toBe(400);
  expect((await writer.status()).projected).toBe(head);
  await expect(setInDigest(sql, topic, true)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  expect((await readPage(sql, topic)).in_digest).toBe(false);
  const { baseline } = await writer.status();
  client.detach(); await writer.close();
  await bind(await TopicWriter.rebuild(options({ databaseUrl: targetUrl }), baseline!), target, targetUrl);
  await expect(updatePage(target, { slug: topic, append: "stable append", ...agent }, "append-1"))
    .rejects.toMatchObject({ code: "already-published", detail: { version: 7 } });
  await expect(updatePage(target, { slug: topic, append: "changed retry", ...agent }, "append-1"))
    .rejects.toMatchObject({ code: "operation-id-reused" });
  expect((await readPage(target, topic)).body).toBe(original);
});

it("refuses a second transaction on the same pool without disturbing either database", async () => {
  const client = await bind(await TopicWriter.enroll(options(), group));
  await createTrialRepository(repository + "-other");
  await createPage(target, { slug: "topics/boat", title: "Boat", body: "A second group.", ...agent });
  const [boat] = await target<{ id: string; slug: string }[]>`SELECT id, slug FROM page WHERE slug = 'topics/boat'`;
  const other = await bind(await TopicWriter.enroll({ repository: repository + "-other", databaseUrl: targetUrl },
    [{ id: boat!.id, slug: boat!.slug }]), target, targetUrl);
  expect(pageWriter(target, "topics/boat")).toBe(other.writer);
  expect(pageWriter(sql, topic)).toBe(client.writer);
  expect(pageWriter(target, topic)).toBeUndefined();
  for (const slug of [topic, "notes/outside"]) {
    expect(() => detach.push(registerPageWriter(sql, other.writer, [slug])))
      .toThrow(expect.objectContaining({ code: "writer-already-selected" }));
  }
  expect(pageWriter(sql, topic)).toBe(client.writer);
  expect(pageWriter(sql, "notes/outside")).toBeUndefined();
  client.detach();
  expect(pageWriter(sql, topic)).toBeUndefined();
  const replacement = registerPageWriter(sql, client.writer, [topic]);
  client.detach();
  expect(pageWriter(sql, topic)).toBe(client.writer);
  replacement();
  expect(pageWriter(sql, topic)).toBeUndefined();
});

it("searches non-page records when Git is disconnected but refuses any query that needs pages", async () => {
  await bind(await TopicWriter.enroll(options(), group));
  const [row] = await sql`INSERT INTO entity (id, kind, name) VALUES (gen_random_uuid(), 'thing', 'FictionalZeppelin') RETURNING id`;
  await rename(repository, repository + "-disconnected");
  try {
    for (const kinds of ["entity", "obs,intent,entity"]) {
      expect(await api("GET", "/search?q=FictionalZeppelin&in=" + kinds)).toMatchObject({
        status: 200, data: { results: [{ kind: "entity", id: row!.id }] },
      });
    }
    expect(await search(sql, { q: " " })).toEqual([]);
    for (const filter of ["", "&in=", "&in=page", "&in=entity,page"]) {
      expect(await api("GET", "/search?q=FictionalZeppelin" + filter)).toMatchObject({
        status: 409, data: { error: { code: "topic-writer-unavailable" } },
      });
    }
  } finally {
    await rename(repository + "-disconnected", repository);
    await sql`DELETE FROM entity WHERE id = ${row!.id}`;
  }
});

it("reconciles a same-process publication failure and isolates disconnected or old clients", async () => {
  let fail = true;
  const { writer } = await bind(await TopicWriter.enroll(options({ boundary: async (point, tx) => {
    if (fail && point === "after-projection") { fail = false; await tx!`SELECT 1 / 0`; }
  } }), group));
  const pending = await put({ append: "published once", operation_id: "lost-append" });
  expect(pending).toMatchObject({ status: 409, data: { error: { code: "publication-pending" } } });
  // The next real handler reconciles before exposing the view, in this process.
  expect((await api("GET", "/pages/" + topic)).data.body).toContain("published once");
  expect(await put({ append: "published once", operation_id: "lost-append" })).toMatchObject({ status: 409, data: { error: { code: "already-published" } } });
  const old = await checkedDatabase(sourceUrl);
  try { await expect(updatePage(old, { slug: topic, base: 5, body: "old client", ...agent })).rejects.toMatchObject({ code: "topic-writer-unavailable" }); }
  finally { await old.end(); }
  await rename(repository, repository + "-disconnected");
  try {
    expect(await api("GET", "/pages/" + topic)).toMatchObject({ status: 409, data: { error: { code: "topic-writer-unavailable" } } });
    await expect(getNotes(sql, { slug: topic })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await expect(getNotes(sql, { graph: true })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await expect(getNotes(sql, { slug: "notes/outside" })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await expect(getChanges(sql, new Date("2025-01-01"))).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    expect((await put({ base: 5, body: "draft kept by caller" })).status).toBe(409);
    await updatePage(sql, { slug: "notes/outside", append: "Still writable.", ...agent });
    expect((await readPage(sql, "notes/outside")).body).toContain("Still writable.");
    await createPage(sql, { slug: "days/2026-01-01", title: "Day", body: "Generated day.", ...agent });
    await createPage(sql, { slug: "topics/new", title: "New", body: "Not enrolled.", via: "seed" });
    await createPage(sql, { slug: "agent", title: "Guidance", body: "Fictional guidance.", ...agent });
    await createPage(sql, { slug: "inbox", title: "Inbox", body: "Capture.", ...agent });
  } finally { await rename(repository + "-disconnected", repository); }
  expect((await writer.status()).members).toEqual(group);
});

it("carries CLI operation IDs over loopback HTTP and returns exit 6 without replaying append", async () => {
  const client = await bind(await TopicWriter.enroll(options(), group));
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const body = Buffer.concat(chunks);
    const response = await handleApi(new Request(`http://127.0.0.1:${port}` + req.url, {
      method: req.method, headers: req.headers as Record<string, string>,
      ...(body.length ? { body } : {}),
    }));
    res.writeHead(response.status, Object.fromEntries(response.headers)); res.end(await response.text());
  });
  // The editor rehearsal may already be listening on 3983.
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("missing loopback port");
  const port = String(address.port);
  const cli = (args: string[], input?: string): Promise<{ code: number; stdout: string; stderr: string }> => new Promise((resolve) => {
    const child = execFile(process.execPath, ["cli/lor.mjs", ...args], { env: {
      PATH: process.env.PATH, HOME: root, LOR_ENV_FILE: "/dev/null", LOR_PORT: port,
      LOR_AGENT_TOKEN: "fictional-client-token", LOR_THREAD: "fictional-cli",
    } }, (err, stdout, stderr) => resolve({ code: err ? Number(err.code) : 0, stdout, stderr }));
    child.stdin!.end(input);
  });
  try {
    const read = await cli(["page", "read", topic]);
    expect(read.code).toBe(0); expect(JSON.parse(read.stdout)).toMatchObject({ version: 4, body: original });
    const args = ["page", "update", topic, "--append", "--operation-id", "cli-append"];
    expect((await cli(args, "CLI append.\n")).code).toBe(0);
    expect(await cli(args, "CLI append.\n")).toMatchObject({ code: 6, stderr: expect.stringContaining("already-published") });
    expect(await cli(args, "Changed input.\n")).toMatchObject({ code: 6, stderr: expect.stringContaining("operation-id-reused") });
    expect(await cli(["page", "update", topic, "--append"], "No ID.\n")).toMatchObject({ code: 6, stderr: expect.stringContaining("operation-id-required") });
    const body = (await readPage(sql, topic)).body;
    expect(body.split("CLI append.")).toHaveLength(2);
    const dry = await cli(["page", "update", topic, "--base", "5", "--find", "CLI append.", "--replace", "CLI replacement.", "--operation-id", "cli-find", "--dry-run"]);
    expect(dry.code).toBe(0); expect(JSON.parse(dry.stdout).dry_run).toBe(true);
    expect((await cli(["page", "update", topic, "--base", "5", "--find", "CLI append.", "--replace", "CLI replacement.", "--operation-id", "cli-find"])).code).toBe(0);
    await client.writer.reverse(); client.detach();
    expect(await cli(["page", "update", topic, "--append", "--operation-id", "inactive"], "No guarantee.\n")).toMatchObject({ code: 6, stderr: expect.stringContaining("operation-id-unsupported") });
  } finally { server.closeAllConnections(); await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve())); }
});

it("refuses a client pool bound to another database before routing any request", async () => {
  const writer = await TopicWriter.enroll(options(), group);
  await expect(bindTopicClients(target, writer, targetUrl)).rejects.toThrow();
  expect((await readPage(target, "notes/outside")).version).toBe(1);
});
