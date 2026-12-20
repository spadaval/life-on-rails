// Validate explicit disposable connections before loading the application's env or pool.
import { execFile } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { rename } from "node:fs/promises";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { agent, checkedDatabase, clean, fixture, topicSlug, daySlug } from "./fixture.js";
const url = process.env.LOR_TOPIC_SOURCE_URL ?? "";
let db: Awaited<ReturnType<typeof checkedDatabase>>, observer: typeof db;
let f: Awaited<ReturnType<typeof fixture>>;
let install: typeof import("../../scripts/mixed-page-trial.js").installMixedPageTrial;
let pages: typeof import("../../src/server/memory/pages.js");
let getNotes: typeof import("../../src/server/memory/notes.js").getNotes;
let trial: Awaited<ReturnType<typeof install>> | undefined;
let api: typeof import("../../src/server/api/v1.js").handleApi;
let topicFault = "", datedFault = "";
beforeAll(async () => {
  db = await checkedDatabase(url); observer = await checkedDatabase(url);
  ({ installMixedPageTrial: install } = await import("../../scripts/mixed-page-trial.js"));
  pages = await import("../../src/server/memory/pages.js");
  ({ getNotes } = await import("../../src/server/memory/notes.js"));
});
beforeEach(async () => {
  await clean(db); topicFault = datedFault = "";
  f = await fixture(db, url, { topic: async p => { if (p === topicFault) throw Error("fictional interrupted publication"); },
    dated: async p => { if (p === datedFault) throw Error("fictional interrupted publication"); } });
  await pages.createPage(db, { slug: "notes/control", title: "Fictional control", body: `[[${topicSlug}]] [[${daySlug}]] [[notes/not-written]]`, ...agent });
  trial = await install(db, f.options);
});
afterEach(async () => { await trial?.close(); trial = undefined; await f?.close(); await clean(db); });
afterAll(async () => { await db?.end(); await observer?.end(); });

it.each([["topic", "dated"], ["dated", "topic"]] as const)("makes getNotes the first gated call after pending %j publications", async (...order) => {
  const initial = await observer`SELECT slug, head_version FROM page ORDER BY slug`;
  for (const group of order) {
    if (group === "topic") topicFault = "after-ref"; else datedFault = "after-ref";
    await expect(f[group].update({ slug: group === "topic" ? topicSlug : daySlug, base: 4, append: `Pending ${group} 雪\r\n`, ...agent }, `pending-${group}`)).rejects.toMatchObject({ code: "publication-pending" });
    topicFault = datedFault = "";
  }
  expect(await observer`SELECT slug, head_version FROM page ORDER BY slug`).toEqual(initial);
  const notes = await getNotes(db, { slug: topicSlug, graph: true });
  expect(notes.unavailable).toBeNull();
  expect(notes.pages.filter(p => [topicSlug, daySlug].includes(p.slug)).map(p => p.head_version)).toEqual([5, 5]);
  expect(notes.page?.view.body).toContain("Pending topic 雪\r\n");
  expect(notes.page?.history.map(h => h.version)).toEqual([5, 4, 1]);
  expect(notes.page?.backlinks.map(p => p.slug).sort()).toEqual([daySlug, "notes/control"].sort());
  expect(notes.page?.missing).toEqual(["notes/not-written"]);
});

it.each([["topic"], ["dated"], ["topic", "dated"]] as const)("filters every Notes projection during outage %j", async (...groups) => {
  const offline = groups.map(group => f.options[group].repository);
  for (const repo of offline) await rename(repo, repo + "-offline");
  try {
    const excluded = (slug: string) => (groups.includes("topic" as never) && slug === topicSlug) || (groups.includes("dated" as never) && /^(days|weeks)\//.test(slug));
    for (const slug of [topicSlug, daySlug, "notes/control"]) for (const graph of [false, true]) {
      const notes = await getNotes(db, { slug, graph });
      expect(notes.unavailable).not.toBeNull();
      expect(notes.unavailableGroups).toEqual({ topics: groups.includes("topic" as never) ? [topicSlug] : [], dated: groups.includes("dated" as never) });
      expect(notes.pages.some(p => excluded(p.slug))).toBe(false);
      expect(notes.pages.flatMap(p => p.links).some(excluded)).toBe(false);
      expect(Object.keys(notes.layout ?? {}).some(excluded)).toBe(false);
      if (excluded(slug)) expect(notes.page).toBeNull();
      else {
        expect(notes.page?.view.slug).toBe(slug);
        expect(notes.page?.backlinks.some(p => excluded(p.slug))).toBe(false);
        expect(notes.page?.missing).toEqual(["notes/not-written"]);
        await pages.updatePage(db, { slug, base: notes.page!.view.head_version, body: notes.page!.view.body + "Healthy scoped save\r\n", ...agent });
      }
    }
    for (const slug of [topicSlug, daySlug].filter(excluded)) {
      await expect(pages.readPage(db, slug)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
      await expect(pages.updatePage(db, { slug, base: 4, body: "Refused draft", ...agent })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    }
    await expect(pages.searchPages(db, "Fictional")).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    const { getChanges } = await import("../../src/server/memory/changes.js");
    const { getContext } = await import("../../src/server/memory/context.js");
    await expect(getChanges(db, new Date("2025-01-01"))).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await expect(getContext(db)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  } finally { for (const repo of offline) await rename(repo + "-offline", repo); }
});

it("does not hide an unknown callback error as a group outage", async () => {
  const failure = new Error("fictional programming error");
  trial!.writer.read = async () => { throw failure; };
  await expect(getNotes(db, {})).rejects.toBe(failure);
});

it("runs ordinary readers, search, context, API and CLI with exact receipts", async () => {
  // API uses the application pool; install the same verified trial there separately.
  const { sql } = await import("../../src/db/client.js");
  const { env } = await import("../../src/server/env.js");
  const app = await install(sql, f.options);
  ({ handleApi: api } = await import("../../src/server/api/v1.js"));
  env.LOR_AGENT_TOKEN = "fictional-mixed-token";
  const request = async (method: string, suffix: string, body?: object) => {
    const response = await api(new Request("http://127.0.0.1/api/v1" + suffix, { method,
      headers: { authorization: "Bearer fictional-mixed-token", "content-type": "application/json" },
      ...(body ? { body: JSON.stringify({ ...body, thread: "fictional-mixed" }) } : {}) }));
    return { status: response.status, body: await response.json() };
  };
  try {
    for (const slug of [topicSlug, daySlug]) {
      expect(await request("GET", "/pages/" + slug)).toMatchObject({ status: 200, body: { version: 4 } });
      expect(await pages.pageHistory(db, slug)).toMatchObject([{ version: 4 }, { version: 1 }]);
      expect(await pages.readPage(db, slug, 1)).toMatchObject({ title: "An early fictional title", body: "Old fictional body.\r\n" });
      expect((await pages.searchPages(db, "Fictional")).map(p => p.slug)).toContain(slug);
      expect(await request("PUT", "/pages/" + slug, { base: 4, append: "API append 雪\r\n", operation_id: "api-" + slug.replace("/", "-") })).toMatchObject({ status: 200 });
      expect(await request("PUT", "/pages/" + slug, { base: 4, append: "API append 雪\r\n", operation_id: "api-" + slug.replace("/", "-") })).toMatchObject({ status: 409, body: { error: { code: "already-published", detail: { version: 5 } } } });
    }
    const { search } = await import("../../src/server/memory/search.js");
    expect((await search(db, { q: "Fictional", in: ["page"] })).map(p => p.id)).toEqual(expect.arrayContaining([topicSlug, daySlug]));
    const { getChanges } = await import("../../src/server/memory/changes.js");
    const { getContext } = await import("../../src/server/memory/context.js");
    expect((await getChanges(db, new Date("2025-01-01"))).results.find(g => g.kind === "page")?.items.map(p => p.id)).toEqual(expect.arrayContaining([topicSlug, daySlug]));
    expect((await getContext(db)).recent_pages.map(p => p.slug)).toEqual(expect.arrayContaining([topicSlug, daySlug]));
    expect(await request("POST", "/pages", { slug: "days/2026-12-02", title: "First date", body: "First fictional date." })).toMatchObject({ status: 200 });
    const server = createServer(async (req, res) => {
      const chunks = []; for await (const c of req) chunks.push(Buffer.from(c));
      const body = Buffer.concat(chunks), response = await api(new Request(`http://127.0.0.1:${port}${req.url}`, { method: req.method,
        headers: req.headers as Record<string, string>, ...(body.length ? { body } : {}) }));
      res.writeHead(response.status, Object.fromEntries(response.headers)); res.end(await response.text());
    });
    server.listen(0, "127.0.0.1"); await once(server, "listening");
    const port = (server.address() as { port: number }).port;
    const cli = (args: string[], text?: string) => new Promise<{ code: number; stdout: string; stderr: string }>(resolve => {
      const child = execFile(process.execPath, ["cli/lor.mjs", ...args], { env: { PATH: process.env.PATH, HOME: f.root, LOR_ENV_FILE: "/dev/null", LOR_PORT: String(port), LOR_AGENT_TOKEN: "fictional-mixed-token", LOR_THREAD: "fictional-cli" } },
        (err, stdout, stderr) => resolve({ code: err ? Number(err.code) : 0, stdout, stderr })); child.stdin!.end(text);
    });
    try {
      for (const slug of [topicSlug, daySlug]) {
        expect((await cli(["page", "read", slug])).code).toBe(0);
        const args = ["page", "update", slug, "--append", "--operation-id", "cli-" + slug.replace("/", "-")];
        expect((await cli(args, "CLI exact append 雪\r\n")).code).toBe(0);
        expect(await cli(args, "CLI exact append 雪\r\n")).toMatchObject({ code: 6, stderr: expect.stringContaining("already-published") });
        expect((await pages.pageHistory(db, slug)).map(v => v.version)).toEqual([6, 5, 4, 1]);
        expect((await pages.readPage(db, slug)).body.match(/CLI exact append/g)).toHaveLength(1);
      }
    } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
  } finally { await app.close(); await sql.end(); }
});

it.each(["topic", "dated"] as const)("acknowledges the exact %s editor request once after interrupted publication or reply loss", async group => {
  const { saveNote } = await import("../../src/server/memory/notes.js");
  const slug = group === "topic" ? topicSlug : daySlug;
  const input = { slug, base: 4, body: (await pages.readPage(db, slug)).body + "Exact editor draft 雪\r\n", operationId: "editor-request" };
  if (group === "topic") topicFault = "after-ref"; else datedFault = "after-ref";
  expect(await saveNote(db, input)).toMatchObject({ status: "pending", code: "publication-pending" });
  topicFault = datedFault = "";
  expect(await saveNote(db, input)).toEqual({ status: "saved", version: 5, changed: false, warnings: [] });
  expect(await saveNote(db, input)).toEqual({ status: "saved", version: 5, changed: false, warnings: [] });
  expect(await saveNote(db, { ...input, body: "Changed retry bytes" })).toMatchObject({ status: "refused", code: "operation-id-reused" });
  expect(await saveNote(db, { ...input, operationId: "fresh-but-stale" })).toMatchObject({ status: "refused", code: "stale-base" });
  expect((await pages.readPage(db, slug)).body).toBe(input.body);
  expect((await pages.pageHistory(db, slug)).map(v => v.version)).toEqual([5, 4, 1]);
  // Ordinary SQL editing has no receipt contract and keeps its existing write path.
  expect(await saveNote(db, { slug: "notes/control", base: 1, body: "Ordinary editor save", operationId: "ordinary-editor" })).toMatchObject({ version: 2, changed: true });
});
