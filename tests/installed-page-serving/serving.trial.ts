import { rename, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { createServer } from "node:http";
import { once } from "node:events";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { PageWriter } from "../../scripts/page-writer-core.js";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { checkedDatabase, clean, fixture, agent, topicSlug, nestedSlug, daySlug } from "../installed-topic-writer/fixture.js";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION } from "../../scripts/installed-topic-writer.js";
import { DatedWriter } from "../../scripts/dated-writer.js";
import { installPageServing, type ServingSettings } from "../../src/server/memory/pageServing.js";
import * as pages from "../../src/server/memory/pages.js";
import { getNotes, saveNote } from "../../src/server/memory/notes.js";
import { registerPageWriter, withPageRead } from "../../src/server/memory/client.js";
const url = process.env.LOR_TOPIC_SOURCE_URL!;
let db: Awaited<ReturnType<typeof checkedDatabase>>, observer: typeof db;
let f: Awaited<ReturnType<typeof fixture>>, topic: Awaited<ReturnType<typeof Topic.open>>;
let serving: ReturnType<typeof installPageServing> | undefined;
let settings: ServingSettings;
const handles: { close(): Promise<void> }[] = [];
let topicFault = "", dateFault = "";
const originalAuthors = new Map<string, Awaited<ReturnType<typeof pages.pageAuthors>>>();
async function bind(overrides: Partial<ServingSettings> = {}) {
  await serving?.close();
  serving = installPageServing(db, { ...settings, ...overrides });
  return serving;
}
beforeAll(async () => { db = await checkedDatabase(url); observer = await checkedDatabase(url); });
beforeEach(async () => {
  await clean(db); f = await fixture(db, url); topicFault = dateFault = "";
  for (const slug of [topicSlug, daySlug]) originalAuthors.set(slug, await pages.pageAuthors(db, slug));
  const options = { ...f.options, boundary: async (p: string) => { if (p === topicFault) throw Error("fictional interruption"); } };
  const plan = await Topic.inspect(options); topic = await Topic.activate(options, plan.members, plan.pin, TOPIC_CONFIRMATION);
  const controlBody = `Fictional control [[${topicSlug}]] [[${daySlug}]] [[notes/not-written]]`;
  await db`UPDATE public.page SET body=${controlBody} WHERE slug='notes/control'`;
  await db`UPDATE public.page_version SET body=${controlBody} WHERE page_id=(SELECT id FROM public.page WHERE slug='notes/control') AND version=4`;
  settings = { DATABASE_URL: url, LOR_TOPIC_MODE: "git", LOR_TOPIC_REPOSITORY: f.options.repository, LOR_TOPIC_PREFIX: "Wiki",
    LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: f.options.repository, LOR_DATED_PREFIX: "Journal" };
});
afterEach(async () => { vi.restoreAllMocks(); await serving?.close(); serving = undefined; for (const h of handles.splice(0)) await h.close(); await topic?.close(); await f?.close(); await clean(db); });
afterAll(async () => { await db?.end(); await observer?.end(); });

it.each([["topics", "dated"], ["dated", "topics"]] as const)("repairs both ref moves on the first mixed read, order %j", async (...order) => {
  const dated = await DatedWriter.open({ ...f.datedOptions, boundary: async p => { if (p === dateFault) throw Error("fictional interruption"); } }); handles.push(dated);
  const prior = await observer`SELECT slug, head_version FROM page ORDER BY slug`;
  for (const group of order) {
    if (group === "topics") topicFault = "after-ref"; else dateFault = "after-ref";
    await expect((group === "topics" ? topic : dated).update({ slug: group === "topics" ? topicSlug : daySlug, base: 4, append: `Published ${group} 雪\r\n`, ...agent }, "pending-" + group)).rejects.toMatchObject({ code: "publication-pending" });
    topicFault = dateFault = "";
  }
  expect(await observer`SELECT slug, head_version FROM page ORDER BY slug`).toEqual(prior);
  await bind();
  const notes = await getNotes(db, { slug: topicSlug, graph: true });
  expect(notes.page?.backlinks.map(p => p.slug)).toContain("notes/control");
  expect(notes.pages.find(p => p.slug === topicSlug)?.links).toContain("notes/control");
  expect(notes.unavailable).toBeNull(); expect(notes.page?.view.body).toContain("Published topics 雪\r\n");
  expect(notes.pages.filter(p => [topicSlug, daySlug].includes(p.slug)).map(p => p.head_version)).toEqual([5, 5]);
  expect(await withPageRead(db, async tx => (await tx`SELECT current_setting('lor_topic_writer.writing', true) AS topics, current_setting('lor_dated_writer.writing', true) AS dated`)[0])).toMatchObject({ topics: "", dated: "" });
  expect(notes.page).toMatchObject({ destination: "Wiki/topics/airship.md", fileCommand: "lor-topic review topics/airship" });
});

it("rolls back both SQL repairs on callback failure, then retries without duplicate versions", async () => {
  const dated = await DatedWriter.open({ ...f.datedOptions, boundary: async p => { if (p === "after-ref") throw Error("fictional interruption"); } }); handles.push(dated);
  topicFault = "after-ref";
  for (const [writer, slug] of [[topic, topicSlug], [dated, daySlug]] as const)
    await expect(writer.update({ slug, base: 4, body: "Pending published bytes", ...agent }, "pending-" + slug.replaceAll('/', '-'))).rejects.toMatchObject({ code: "publication-pending" });
  topicFault = ""; await bind();
  const failure = Error("reader failed after repair");
  await expect(withPageRead(db, async () => { throw failure; })).rejects.toBe(failure);
  expect((await observer`SELECT head_version FROM page WHERE slug IN (${topicSlug}, ${daySlug})`).map(p => p.head_version)).toEqual([4, 4]);
  const notes = await getNotes(db, {}); expect(notes.unavailable).toBeNull();
  expect((await observer`SELECT head_version FROM page WHERE slug IN (${topicSlug}, ${daySlug})`).map(p => p.head_version)).toEqual([5, 5]);
});

it.each(["topic", "dated", "both"])("keeps exact healthy reads and writes during %s marker loss", async lost => {
  await bind(); await getNotes(db, {});
  const markers = (lost === "both" ? ["topic", "dated"] : [lost]).map(g => path.join(f.options.repository, `.git/lor-${g}-writer.json`));
  for (const marker of markers) await rename(marker, marker + ".offline");
  try {
    const dead = (slug: string) => slug.startsWith("topics/") ? lost !== "dated" : slug.startsWith("days/") ? lost !== "topic" : false;
    for (const slug of [topicSlug, daySlug, "notes/control"]) {
      const notes = await getNotes(db, { slug, graph: true });
      expect(notes.unavailable).not.toBeNull();
      expect(notes.pages.some(p => dead(p.slug))).toBe(false);
      expect(notes.pages.flatMap(p => p.links).some(dead)).toBe(false);
      expect(Object.keys(notes.layout ?? {}).some(dead)).toBe(false);
      if (dead(slug)) {
        expect(notes.page).toBeNull();
        await expect(pages.readPage(db, slug, 1)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
        expect(await saveNote(db, { slug, base: 4, body: "Keep this refused draft", operationId: "refused-draft" })).toMatchObject({ status: "refused" });
      } else {
        expect(notes.page?.view.slug).toBe(slug);
        await pages.updatePage(db, { slug, base: 4, body: "Healthy exact save", ...agent }, slug === "notes/control" ? undefined : "healthy-save");
      }
    }
    expect((await pages.createPage(db, { slug: "topics/later-sql", title: "Later SQL", body: "Unenrolled and editable during outage", ...agent })).version).toBe(1);
    expect((await pages.readPage(db, "topics/later-sql")).body).toBe("Unenrolled and editable during outage");
    await expect(pages.searchPages(db, "Fictional")).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  } finally { for (const marker of markers) await rename(marker + ".offline", marker); }
  expect((await getNotes(db, { slug: topicSlug })).unavailable).toBeNull();
});

it.each(["topics", "dated"] as const)("keeps the other group usable with omitted, partial, wrong and disconnected %s settings", async group => {
  const key = group === "topics" ? "LOR_TOPIC" : "LOR_DATED";
  const configurations = [
    { [`${key}_MODE`]: "", [`${key}_REPOSITORY`]: "", [`${key}_PREFIX`]: "" },
    { [`${key}_REPOSITORY`]: "" }, { [`${key}_PREFIX`]: "Wrong" },
    { [`${key}_MODE`]: "off" }, { [`${key}_REPOSITORY`]: path.join(f.root, "disconnected") },
  ];
  for (const [index, configuration] of configurations.entries()) {
    await bind(configuration);
    const bad = group === "topics" ? topicSlug : daySlug, good = group === "topics" ? daySlug : topicSlug;
    await expect(pages.readPage(db, bad)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    const healthy = await pages.readPage(db, good);
    expect((await pages.updatePage(db, { slug: good, base: healthy.head_version, append: "Healthy save despite other settings\n", ...agent }, `settings-${group}-${index}`)).changed).toBe(true);
    const ordinary = await pages.readPage(db, "notes/control");
    expect((await pages.updatePage(db, { slug: ordinary.slug, base: ordinary.head_version, append: "Ordinary settings-outage save\n", ...agent })).changed).toBe(true);
    const notes = await getNotes(db, { slug: good, graph: true });
    expect(notes.page?.view.slug).toBe(good); expect(notes.pages.some(p => p.slug === bad)).toBe(false);
  }
});

it.each([
  ["topics", "member"], ["topics", "control"], ["topics", "guard"], ["topics", "member-row"], ["topics", "trial"],
  ["dated", "member"], ["dated", "control"], ["dated", "guard"], ["dated", "member-row"],
])("keeps the other group readable after damaged %s %s", async (group, damaged) => {
  await bind(); await getNotes(db, {});
  const schema = group === "topics" ? "lor_topic_writer" : "lor_dated_writer";
  const bad = group === "topics" ? topicSlug : daySlug, good = group === "topics" ? daySlug : topicSlug;
  if (damaged === "member" || damaged === "control") await db.unsafe(`DROP TABLE ${schema}.${damaged}`);
  if (damaged === "guard") await db.unsafe(`ALTER TABLE page DISABLE TRIGGER ${group === "topics" ? "lor_topic" : "lor_dated"}_guard`);
  if (damaged === "member-row") await db`DELETE FROM ${db.unsafe(schema + '.member')} WHERE slug=${bad}`;
  if (damaged === "trial") await db`CREATE SCHEMA lor_topic_trial`;
  const notes = await getNotes(db, { slug: "notes/control", graph: true });
  if (group === "topics") expect(notes.unavailableGroups.topicNamespace).toBe(true);
  else expect(notes.unavailableGroups.dated).toBe(true);
  const excluded = (slug: string) => group === "topics" ? slug.startsWith("topics/") : /^(days|weeks)\//.test(slug);
  expect(notes.pages.some(p => excluded(p.slug))).toBe(false);
  expect(notes.page?.missing).not.toContain(bad);
  await expect(pages.createPage(db, { slug: bad, title: "Duplicate", body: "Refused", ...agent })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  expect((await pages.readPage(db, good)).version).toBe(4);
  if (damaged === "member" || damaged === "control") {
    // Structural SQL damage is outside the serving guarantee. Surviving
    // triggers fail closed even for unrelated rows; never bypass or repair them.
    const before = await pages.readPage(db, "notes/control"), history = await pages.pageHistory(db, "notes/control");
    const rows = await db`SELECT * FROM public.page ORDER BY id`, versions = await db`SELECT * FROM public.page_version ORDER BY page_id, version`;
    // The underlying guard still refuses, independently of app error translation.
    await expect(db`UPDATE public.page SET body=body WHERE slug='notes/control'`).rejects.toMatchObject({ code: "42P01" });
    await expect(pages.updatePage(db, { slug: "notes/control", base: before.head_version, body: "Refused candidate must never commit", ...agent })).rejects.toMatchObject({ code: "page-guard-damaged" });
    for (const slug of ["notes/control", good]) {
      const refused = await saveNote(db, { slug, base: 4, body: `Latest retained ${slug} draft 雪\n`, operationId: "never-published" });
      expect(refused).toMatchObject({ status: "refused", code: "page-guard-damaged" });
      expect("message" in refused && refused.message).toContain("separate copy");
      expect(JSON.stringify(refused)).not.toMatch(/lor_(topic|dated)_writer|42P01|SELECT|\/tmp\//);
    }
    await expect(pages.createPage(db, { slug: "notes/new", title: "New ordinary note", body: "Retained new draft", ...agent })).rejects.toMatchObject({ code: "page-guard-damaged" });
    await expect(pages.setInDigest(db, "notes/control", true)).rejects.toMatchObject({ code: "page-guard-damaged" });
    expect(await db`SELECT * FROM public.page ORDER BY id`).toEqual(rows);
    expect(await db`SELECT * FROM public.page_version ORDER BY page_id, version`).toEqual(versions);
    expect(await pages.readPage(db, "notes/control")).toEqual(before);
    expect(await pages.pageHistory(db, "notes/control")).toEqual(history);
    expect(await db`SELECT count(*)::int AS n FROM pg_trigger WHERE tgname IN ('lor_topic_guard','lor_dated_guard','lor_topic_truncate','lor_dated_truncate') AND tgenabled='O'`).toMatchObject([{ n: 8 }]);
  }
});

it("does not report unrelated application and database errors as a known Notes refusal", async () => {
  const binding = await bind();
  for (const error of [new TypeError("unexpected application state"), Object.assign(Error('relation "unrelated" does not exist'), { code: "42P01" })]) {
    const spy = vi.spyOn(binding.writer, "select").mockRejectedValue(error);
    await expect(saveNote(db, { slug: "notes/control", base: 4, body: "Keep draft" })).rejects.toBe(error);
    spy.mockRestore();
  }
});

it("distinguishes a missing new topic, duplicate enrolled create, dates and SQL topics", async () => {
  await bind();
  await expect(pages.readPage(db, "topics/not-created")).rejects.toMatchObject({ name: "NotFound" });
  await expect(pages.createPage(db, { slug: topicSlug, title: "Duplicate", body: "Never replaces", ...agent })).rejects.toMatchObject({ code: "page-exists" });
  expect((await pages.createPage(db, { slug: "topics/new", title: "New SQL", body: "Ordinary new topic", ...agent })).version).toBe(1);
  expect((await getNotes(db, { slug: "topics/new" })).page?.destination).toBeNull();
  expect((await pages.createPage(db, { slug: "days/2026-12-02", title: "New date", body: "Published date", ...agent }, "new-day")).version).toBe(1);
  expect((await getNotes(db, { slug: "days/2026-12-02" })).page?.destination).toBe("Journal/days/2026-12-02.md");
  expect((await getNotes(db, { slug: topicSlug, version: 1 })).page?.destination).toBeNull();
  expect((await pages.createPage(db, { slug: "briefs/2026-12-02", title: "Brief", body: "SQL brief", ...agent })).version).toBe(1);
});

it("serves newer SQL after reversal with omitted or matching off settings, refusing contradictions", async () => {
  await topic.reverse();
  await pages.updatePage(db, { slug: topicSlug, base: 4, body: "Newer SQL after reversal", ...agent });
  for (const overrides of [
    { LOR_TOPIC_MODE: "off" }, { LOR_TOPIC_MODE: "", LOR_TOPIC_REPOSITORY: "", LOR_TOPIC_PREFIX: "" },
  ]) {
    await bind(overrides);
    expect((await pages.readPage(db, topicSlug)).body).toBe("Newer SQL after reversal");
    expect((await getNotes(db, { slug: topicSlug })).page?.destination).toBeNull();
    expect((await pages.readPage(db, daySlug)).version).toBe(4);
  }
  for (const overrides of [{}, { LOR_TOPIC_MODE: "off", LOR_TOPIC_PREFIX: "Wrong" }, { LOR_TOPIC_MODE: "off", LOR_TOPIC_REPOSITORY: "" }]) {
    await bind(overrides); await expect(pages.readPage(db, topicSlug)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  }
});

it("preserves file drafts and exact editor receipts, rejecting a reused request and stale base", async () => {
  await bind(); const file = path.join(f.options.repository, "Wiki", topicSlug + ".md");
  await writeFile(file, "Unimported disk draft 雪\r\n");
  const input = { slug: topicSlug, base: 4, body: "Browser draft 雪\r\n", operationId: "exact-editor" };
  expect(await saveNote(db, input)).toMatchObject({ status: "refused" });
  expect(await readFile(file, "utf8")).toBe("Unimported disk draft 雪\r\n");
  const published = (await pages.readPage(db, topicSlug)).body; expect(published).not.toBe(input.body);
  await writeFile(file, published);
  expect(await saveNote(db, input)).toMatchObject({ status: "saved", version: 5 });
  expect(await saveNote(db, input)).toMatchObject({ status: "saved", version: 5, changed: false });
  expect(await saveNote(db, { ...input, body: "New typing during lost reply" })).toMatchObject({ code: "operation-id-reused" });
  expect(await saveNote(db, { ...input, operationId: "fresh-request" })).toMatchObject({ code: "stale-base" });
  expect((await pages.pageHistory(db, topicSlug)).map(p => p.version)).toEqual([5, 4, 1]);
});

it("keeps replacement registrations attached and rejects a binding to a closed pool", async () => {
  const first = await bind(); await first.close();
  const second = installPageServing(db, settings); serving = second;
  first.detach(); expect((await pages.readPage(db, topicSlug)).version).toBe(4);
  const other = await checkedDatabase(url), binding = installPageServing(other, settings);
  await other.end();
  await expect(pages.readPage(other, topicSlug)).rejects.toBeDefined(); await binding.close();
});


it("rolls back the first repair when the second repair fails, then retries both", async () => {
  const dated = await DatedWriter.open({ ...f.datedOptions, boundary: async p => { if (p === "after-ref") throw Error("fictional interruption"); } }); handles.push(dated);
  topicFault = "after-ref";
  for (const [w, slug] of [[topic, topicSlug], [dated, daySlug]] as const)
    await expect(w.update({ slug, base: 4, body: "Pending at both refs", ...agent }, "between-" + slug.replaceAll('/', '-'))).rejects.toMatchObject({ code: "publication-pending" });
  topicFault = ""; await bind();
  const original = PageWriter.prototype.prepareRead; let count = 0;
  const spy = vi.spyOn(PageWriter.prototype, "prepareRead").mockImplementation(async function (this: PageWriter, tx) {
    if (++count === 2) throw Error("failure between repairs");
    return original.call(this, tx);
  });
  await expect(withPageRead(db, async () => "no result can escape")).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  expect(count).toBe(2);
  expect((await observer`SELECT head_version FROM page WHERE slug IN (${topicSlug}, ${daySlug})`).map(p => p.head_version)).toEqual([4, 4]);
  expect((await observer`SELECT projected FROM lor_topic_writer.control`)[0]!.projected).not.toBeNull();
  spy.mockRestore();
  expect((await getNotes(db, {})).pages.filter(p => [topicSlug, daySlug].includes(p.slug)).map(p => p.head_version)).toEqual([5, 5]);
});

it.each(["boot", "direct"])("discovers independent groups after restart through %s", async entry => {
  const exec = promisify(execFile);
  const worker = async (overrides: Record<string, string>) => {
    const result = await exec(process.execPath, ["--import", "tsx", "tests/installed-page-serving/serving-worker.ts", entry], {
      env: { ...process.env, ...settings, ...overrides, HOME: f.root }, maxBuffer: 1 << 20,
    });
    return JSON.parse(result.stdout.trim().split("\n").at(-1)!);
  };
  for (const group of ["TOPIC", "DATED"]) {
    const bad = group === "TOPIC" ? topicSlug : daySlug, good = group === "TOPIC" ? daySlug : topicSlug;
    for (const overrides of [
      { [`LOR_${group}_MODE`]: "", [`LOR_${group}_REPOSITORY`]: "", [`LOR_${group}_PREFIX`]: "" },
      { [`LOR_${group}_REPOSITORY`]: "" }, { [`LOR_${group}_PREFIX`]: "Wrong" },
      { [`LOR_${group}_REPOSITORY`]: path.join(f.root, "missing") },
    ]) {
      const r = await worker(overrides);
      expect(r.results[bad]).toMatchObject({ code: "topic-writer-unavailable" });
      expect(r.results[good]).toMatchObject({ version: 4 }); expect(r.results["notes/control"]).toMatchObject({ version: 4 });
      expect(r.slugs).not.toContain(bad); expect(r.traces).toEqual({ topics: true, dated: true });
    }
  }
  for (const lost of [["topic"], ["dated"], ["topic", "dated"]]) {
    const markers = lost.map(g => path.join(f.options.repository, `.git/lor-${g}-writer.json`));
    for (const marker of markers) await rename(marker, marker + ".offline");
    try {
      const cold = await worker({});
      expect(cold.results[topicSlug]).toMatchObject(lost.includes("topic") ? { code: "topic-writer-unavailable" } : { version: 4 });
      expect(cold.results[daySlug]).toMatchObject(lost.includes("dated") ? { code: "topic-writer-unavailable" } : { version: 4 });
      expect(cold.results["notes/control"]).toMatchObject({ version: 4 });
    } finally { for (const marker of markers) await rename(marker + ".offline", marker); }
  }
  const r = await worker({ LOR_TOPIC_MODE: "", LOR_TOPIC_REPOSITORY: "", LOR_TOPIC_PREFIX: "", LOR_DATED_MODE: "", LOR_DATED_REPOSITORY: "", LOR_DATED_PREFIX: "" });
  expect(r.slugs).toEqual(["agent", "inbox", "me", "messaging-rules", "notes/control"].filter(s => r.slugs.includes(s)));
  expect(r.results[topicSlug].code).toBe("topic-writer-unavailable"); expect(r.results[daySlug].code).toBe("topic-writer-unavailable");
});

it("does not install a group from settings in ordinary SQL and preserves digest guidance", async () => {
  await topic.reverse(); await f.dated.reverse();
  await db`DROP SCHEMA lor_topic_writer CASCADE`; await db`DROP SCHEMA lor_dated_writer CASCADE`;
  await bind();
  const notes = await getNotes(db, { slug: "notes/control" });
  // With both schemas gone and Git still configured, there is no proof
  // this was an original installation. A missing schema cannot release it.
  expect(notes.page).toBeNull();
  expect(notes.unavailableGroups.topicCandidates).toBe(true);
  await expect(pages.readPage(db, "notes/control")).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  expect((await observer`SELECT to_regnamespace('lor_topic_writer') AS topics, to_regnamespace('lor_dated_writer') AS dated`)[0]).toMatchObject({ topics: null, dated: null });
  await bind({ LOR_TOPIC_MODE: "", LOR_TOPIC_REPOSITORY: "", LOR_TOPIC_PREFIX: "", LOR_DATED_MODE: "", LOR_DATED_REPOSITORY: "", LOR_DATED_PREFIX: "" });
  await pages.setInDigest(db, "notes/control", true);
  expect((await getNotes(db, { slug: "notes/control" })).page?.view.in_digest).toBe(true);
});

it("serializes a concurrent exact save with the first mixed read", async () => {
  await bind();
  const other = await checkedDatabase(url), binding = installPageServing(other, settings);
  handles.push({ async close() { await binding.close(); await other.end(); } });
  const [notes] = await Promise.all([
    getNotes(db, { slug: topicSlug }),
    pages.updatePage(other, { slug: topicSlug, base: 4, body: "Concurrent published topic", ...agent }, "concurrent-save"),
  ]);
  expect([4, 5]).toContain(notes.page?.view.head_version);
  expect((await pages.readPage(db, topicSlug)).body).toBe("Concurrent published topic");
  expect((await pages.pageHistory(db, topicSlug)).map(p => p.version)).toEqual([5, 4, 1]);
});

it("prevents an old dated registration from bypassing installed topic discovery", async () => {
  const { sql } = await import("../../src/db/client.js");
  const detach = registerPageWriter(sql, { read: reader => reader(sql), update: async () => { throw Error("unused"); } }, slug => slug.startsWith("days/"));
  try {
    await expect(pages.readPage(sql, topicSlug)).rejects.toMatchObject({ code: "installed-topic-serving-unavailable" });
    await expect(getNotes(sql, {})).rejects.toMatchObject({ code: "installed-topic-serving-unavailable" });
    expect((await pages.readPage(sql, "notes/control")).version).toBe(4);
  } finally { detach(); }
});

it("runs ordinary readers, search, context, API and CLI with exact receipts", async () => {
  await bind();
  const { sql } = await import("../../src/db/client.js");
  const { env } = await import("../../src/server/env.js");
  const app = installPageServing(sql, settings);
  const { handleApi: api } = await import("../../src/server/api/v1.js");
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
      const authors = await pages.pageAuthors(db, slug);
      expect(authors.length).toBeGreaterThan(0); expect(authors).toEqual(originalAuthors.get(slug));
      expect(await pages.readPage(db, slug, 1)).toMatchObject({ title: "Old fictional title", body: "Historical fictional body\r\n" });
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

it.each(["day", "week"])("shows a recovered %s destination on the first read", async kind => {
  const { weeklyReview, weekNoteSlug } = await import("../../src/server/review.js");
  const monday = "2026-12-07";
  const slug = kind === "day" ? "days/2026-12-05" : weekNoteSlug(monday);
  const writer = await DatedWriter.open({ ...f.datedOptions, boundary: async point => {
    if (point === "after-ref") throw Error("Fictional interruption");
  } });
  handles.push(writer);
  const input = { ...agent, slug, title: "New journal page", body: "Journal bytes 雪\r\n" };
  await expect(writer.create(input, "new-date")).rejects.toMatchObject({ code: "publication-pending" });
  expect(await observer`SELECT 1 FROM public.page WHERE slug=${slug}`).toHaveLength(0);
  await bind();
  const destination = "Journal/" + slug + ".md";
  if (kind === "week") {
    const review = await weeklyReview(db, monday, new Date(monday + "T18:00:00Z"));
    expect(review.note).toMatchObject({ slug, version: 1, body: input.body, destination });
  } else {
    const notes = await getNotes(db, { slug });
    expect(notes.page).toMatchObject({ view: { body: input.body, version: 1 }, destination, fileCommand: "lor-journal review " + slug });
  }
  expect((await getNotes(db, { slug: "notes/control" })).page).toMatchObject({ destination: null, fileCommand: null });
});

it("refuses an empty reversed topic inventory without replacing newer SQL text", async () => {
  await topic.reverse();
  await pages.updatePage(db, { slug: topicSlug, base: 4, body: "Newest SQL bytes", ...agent });
  await db`TRUNCATE lor_topic_writer.member`;
  await bind({ LOR_TOPIC_MODE: "off" });
  await expect(pages.readPage(db, topicSlug)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  expect((await pages.readPage(db, daySlug)).version).toBe(4);
  expect((await observer`SELECT body FROM public.page WHERE slug=${topicSlug}`)[0]?.body).toBe("Newest SQL bytes");
});

it.each(["create", "update"])("refuses %s when selection finishes on a closed registration", async kind => {
  const serving = await bind();
  const select = serving.writer.select!;
  serving.writer.select = async slug => {
    const result = await select(slug);
    expect(result).toBe(true);
    await serving.close();
    return result;
  };
  const slug = kind === "create" ? "days/2026-12-05" : topicSlug;
  const input = { ...agent, slug, title: "A new page", body: "Fresh edit" };
  const send = () => kind === "create"
    ? pages.createPage(db, input, "new-request")
    : pages.updatePage(db, { ...input, base: 4 }, "new-request");
  const dispatch = vi.spyOn(PageWriter.prototype, kind === "create" ? "create" : "update");
  await expect(send()).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  expect(dispatch).not.toHaveBeenCalled();
  const result = await observer`SELECT head_version FROM public.page WHERE slug=${slug}`;
  expect([...result]).toEqual(kind === "create" ? [] : [{ head_version: 4 }]);
  await bind();
  await send();
  expect((await pages.readPage(db, slug)).body).toBe(input.body);
});

it("closes a publisher that finished connecting after the registration closed", async () => {
  const binding = await bind();
  const connect = PageWriter.connectForCoordinator.bind(PageWriter);
  let cleanup;
  vi.spyOn(PageWriter, "connectForCoordinator").mockImplementationOnce(async options => {
    const publisher = await connect(options);
    cleanup = vi.spyOn(publisher, "close");
    await binding.close();
    return publisher;
  });
  await expect(binding.writer.select!(topicSlug)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  expect(cleanup).toHaveBeenCalledOnce();
});
