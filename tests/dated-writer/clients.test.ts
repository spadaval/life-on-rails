// Real client boundary with the production vault adapter. Every row is fictional.
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { beforeEach, afterEach, afterAll, expect, it, vi } from "vitest";
import { sql, connect } from "../../src/db/client.js";
import { env } from "../../src/server/env.js";
import { handleApi } from "../../src/server/api/v1.js";
import { getNotes } from "../../src/server/memory/notes.js";
import { getChanges } from "../../src/server/memory/changes.js";
import { getContext } from "../../src/server/memory/context.js";
import { search } from "../../src/server/memory/search.js";
import { createPage, readPage, updatePage, pageHistory, pageAuthors, revertPage, takeBackVersion, setInDigest } from "../../src/server/memory/pages.js";
import { installPageServing } from "../../src/server/memory/pageServing.js";
import { pageWriter, registerPageWriter } from "../../src/server/memory/client.js";
import { closeDatedServing, initializeDatedServing } from "../../src/server/memory/datedServing.js";
import { saveWeekNote, saveWeekNoteOutcome, weeklyReview } from "../../src/server/review.js";
import { deviceHome } from "../../src/server/device.js";
import { briefLine, wallOne } from "../../src/server/trmnl/device.js";
import { DatedWriter, prepareDatedRepository, DATED_CONFIRMATION, validDatedSlug } from "../../scripts/dated-writer.js";
import { createDatedFiles } from "../../scripts/dated-files.js";
import { fileDigest } from "../../scripts/dated-contract.js";
import { archiveGit as git, checkConnection, localDatabase, readSnapshot } from "../../scripts/page-archive.js";
const exec = promisify(execFile);
const url = process.env.LOR_DATED_SOURCE_URL!;
const slug = "days/2026-12-01", original = "\uFEFF  # Synthetic day\r\n\r\nSee [[notes/control]] and [[briefs/2026-12-01]].  \r\n";
const agent = { via: "agent" as const, sourceRef: "fictional-nightly" };
let checked = false;
let temp: string, repository: string, detach: (() => void) | undefined;
let operator: DatedWriter | undefined;
const options = () => ({ databaseUrl: url, repository, prefix: "Journal", files: createDatedFiles({ repository, prefix: "Journal" }) });
const file = () => path.join(repository, "Journal", slug + ".md");
async function api(method: string, suffix: string, body?: object) {
  const r = await handleApi(new Request("http://127.0.0.1:3983/api/v1" + suffix, { method,
    headers: { authorization: "Bearer synthetic-token", "content-type": "application/json" },
    ...(body ? { body: JSON.stringify({ thread: agent.sourceRef, ...body }) } : {}) }));
  return { status: r.status, data: await r.json() };
}
const put = (body: object) => api("PUT", "/pages/" + slug, body);
async function activate() {
  const plan = await DatedWriter.inspect(options());
  operator = await DatedWriter.activate(options(), plan.members, plan.pin, DATED_CONFIRMATION);
  env.LOR_DATED_MODE = "git"; env.LOR_DATED_REPOSITORY = repository; env.LOR_DATED_PREFIX = "Journal";
  return operator;
}
async function views() {
  const day = (await api("GET", "/day?date=2026-12-01")).data; delete day.now;
  return { notes: await getNotes(sql, { slug, graph: true }), page: await readPage(sql, slug),
    history: await pageHistory(sql, slug), authors: await pageAuthors(sql, slug),
    search: await search(sql, { q: "Synthetic", in: ["page"] }),
    changes: (await getChanges(sql, new Date("2025-01-01"))).results,
    recent: (await getContext(sql)).recent_pages, brief: await briefLine(sql, "2026-12-01"),
    day };
}
beforeEach(async () => {
  checked = false;
  if (process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1" ||
      process.env.DATABASE_URL !== url || process.env.LOR_TEST_DATABASE_URL !== url || !localDatabase(url).database.endsWith("_test")) throw new Error("explicit disposable source required");
  await sql.begin(tx => checkConnection(tx, localDatabase(url))); checked = true;
  await sql`DROP SCHEMA IF EXISTS lor_dated_writer CASCADE`; await sql`DROP SCHEMA IF EXISTS lor_topic_trial CASCADE`;
  await sql`TRUNCATE page, page_version`;
  env.LOR_DATED_MODE = ""; env.LOR_DATED_REPOSITORY = ""; env.LOR_DATED_PREFIX = "";
  env.LOR_AGENT_TOKEN = "synthetic-token";
  temp = await mkdtemp(path.join(tmpdir(), "lor-dated-clients-")); repository = path.join(temp, "vault"); await mkdir(repository);
  await git(null, ["init", "--template=", "--initial-branch=editor", repository]);
  await prepareDatedRepository(repository, "Journal", DATED_CONFIRMATION);
  await createPage(sql, { slug, title: "Synthetic day", body: original, ...agent });
  await createPage(sql, { slug: "notes/control", title: "Control", body: "Synthetic control [[days/2026-12-01]].", ...agent });
  await createPage(sql, { slug: "briefs/2026-12-01", title: "Brief", body: "Watch synthetic clouds.\n", ...agent });
});
afterEach(async () => {
  if (!checked) return;
  detach?.(); detach = undefined; await closeDatedServing(); await operator?.close(); operator = undefined;
  env.LOR_DATED_MODE = ""; env.LOR_DATED_REPOSITORY = ""; env.LOR_DATED_PREFIX = "";
  await sql`DROP SCHEMA IF EXISTS lor_dated_writer CASCADE`; await sql`TRUNCATE page, page_version`;
  if (temp) await rm(temp, { recursive: true, force: true });
});
afterAll(async () => { await sql.end(); });

it("routes clients through one day/week writer, preserves every consumer, controls, day bytes and reversal", async () => {
  const before = await views();
  const w = await activate();
  const switched = await views();
  expect(switched).toEqual({ ...before, notes: { ...before.notes, page: { ...before.notes.page, destination: "Journal/" + slug + ".md", fileCommand: "lor-journal review " + slug } } });
  expect(pageWriter(sql, slug)).toBe(pageWriter(sql, "weeks/2027-w01"));
  expect(pageWriter(sql, "briefs/2026-12-01")).toBeUndefined();
  expect(switched.day.page).toBe(original);
  expect(switched.day.markdown).toContain("## Day page\n\n" + original.trim() + "\n");
  expect((await getNotes(sql, { slug })).page?.backlinks).toContainEqual({ slug: "notes/control", title: "Control" });
  const first = await saveWeekNote(sql, "2027-01-01", null, "Synthetic week", { via: "ui" }, "review-first");
  expect(first).toEqual({ slug: "weeks/2026-w53", version: 1 });
  expect(await saveWeekNote(sql, "2027-01-01", null, "Synthetic week", { via: "ui" }, "review-first")).toEqual(first);
  await saveWeekNote(sql, "2027-01-01", 1, "Synthetic revised week", { via: "ui" }, "review-second");
  expect((await weeklyReview(sql, "2027-01-01", new Date("2027-01-04T18:00Z"))).note).toMatchObject({ version: 2, body: "Synthetic revised week" });
  expect((await pageHistory(sql, first.slug)).map(v => v.version)).toEqual([2]); // UI amend semantics
  await updatePage(sql, { slug, base: 1, body: original + "Owner.\n", via: "ui" });
  await updatePage(sql, { slug, base: 2, body: original + "Owner revised.\n", via: "ui" });
  expect((await pageHistory(sql, slug)).map(v => v.version)).toEqual([3, 1]);
  expect((await put({ base: 1, body: "stale" })).data.error.code).toBe("stale-base");
  expect((await put({ append: "Synthetic once", operation_id: "append-once" })).status).toBe(200);
  expect((await put({ append: "Synthetic once", operation_id: "append-once" })).data.error.code).toBe("already-published");
  await takeBackVersion(sql, slug, 4, { via: "ui" });
  await revertPage(sql, slug, 1, { via: "ui" });
  expect((await readPage(sql, slug)).body).toBe(original);
  await expect(setInDigest(sql, slug, true)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  const latest = await views();
  const snap = await sql.begin(tx => readSnapshot(tx));
  const ref = (await w.status()).projected;
  await w.reverse();
  await expect(readPage(sql, slug)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  await closeDatedServing(); env.LOR_DATED_MODE = ""; env.LOR_DATED_REPOSITORY = ""; env.LOR_DATED_PREFIX = "";
  const reversed = await views();
  expect(reversed).toEqual({ ...latest, notes: { ...latest.notes, page: { ...latest.notes.page, destination: null, fileCommand: null } } });
  expect(await sql.begin(tx => readSnapshot(tx))).toEqual(snap);
  await updatePage(sql, { slug, base: 6, body: "Later ordinary database edit", ...agent });
  expect((await git(path.join(repository, ".git"), ["rev-parse", "refs/lor/dated-pages"])).toString().trim()).toBe(ref);
  expect(await readFile(file(), "utf8")).toBe(original);
  await expect(w.update({ slug, base: 6, body: "stale command", ...agent })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
  await expect(DatedWriter.open(options())).rejects.toMatchObject({ code: "topic-writer-unavailable" });
});

it("uses actual nightly CLI creates and POST receipts, legacy uniqueness and credential refusal", async () => {
  await activate();
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = []; for await (const chunk of req) chunks.push(chunk);
    const reply = await handleApi(new Request("http://127.0.0.1:3983" + req.url, { method: req.method, headers: req.headers as HeadersInit,
      ...(chunks.length ? { body: Buffer.concat(chunks) } : {}) }));
    res.writeHead(reply.status, Object.fromEntries(reply.headers)); res.end(await reply.text());
  });
  server.listen(3983, "127.0.0.1"); await once(server, "listening");
  const cli = async (args: string[]) => {
    try { const r = await exec(process.execPath, ["cli/lor.mjs", ...args], { env: { ...process.env, LOR_URL: "", LOR_PORT: "3983", LOR_AGENT_TOKEN: "synthetic-token", LOR_THREAD: agent.sourceRef } }); return { code: 0, text: r.stdout }; }
    catch (err: any) { return { code: err.code, text: err.stderr }; }
  };
  try {
    await writeFile(path.join(temp, "night.md"), "Synthetic nightly.\r\n");
    const args = ["page", "create", "days/2026-12-02", "--title", "Synthetic nightly", "--file", path.join(temp, "night.md"), "--operation-id", "nightly-create"];
    expect((await cli(args)).code).toBe(0);
    expect((await cli(args)).code).toBe(6); // dropped successful reply, same request
    expect((await cli(["day", "2026-12-02"])).text).toContain("Synthetic nightly.");
    const legacyArgs = args.slice(0, -2); legacyArgs[2] = "days/2026-12-06";
    expect((await cli([...legacyArgs, "--mail", "synthetic-mail-context"])).code).toBe(0);
    expect((await cli(legacyArgs)).code).toBe(6);
    const malformedArgs = [...legacyArgs]; malformedArgs[2] = "days/2026-02-30";
    expect((await cli(malformedArgs)).code).toBe(2);
    expect((await pageHistory(sql, "days/2026-12-06")).length).toBe(1);
    expect((await pageHistory(sql, "days/2026-12-02")).length).toBe(1);
    const request = { slug: "days/2026-12-03", title: "POST", body: "Synthetic POST", operation_id: "post-create" };
    expect((await api("POST", "/pages", request)).status).toBe(200);
    expect((await api("POST", "/pages", request)).data.error.code).toBe("already-published");
    const legacy = { slug: "days/2026-12-04", title: "Legacy", body: "Synthetic legacy" };
    expect((await api("POST", "/pages", legacy)).status).toBe(200);
    expect((await api("POST", "/pages", legacy)).data.error.code).toBe("page-exists");
    const results = await Promise.all([api("POST", "/pages", { ...legacy, slug: "days/2026-12-05" }), api("POST", "/pages", { ...legacy, slug: "days/2026-12-05" })]);
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
    expect((await sql`SELECT count(*)::int AS n FROM page WHERE slug = 'days/2026-12-05'`)[0]!.n).toBe(1);
    env.LOR_AGENT_TOKEN = "";
    expect((await api("GET", "/pages/" + slug)).status).toBe(401);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});

it("refuses missing/partial configuration, unclaimed or owned drafts and disconnected storage without breaking briefs", async () => {
  const w = await activate();
  env.LOR_DATED_MODE = ""; env.LOR_DATED_REPOSITORY = ""; env.LOR_DATED_PREFIX = "";
  expect((await api("GET", "/pages/" + slug)).data.error.code).toBe("topic-writer-unavailable");
  expect((await put({ base: 1, body: "older unconfigured process" })).status).toBe(409);
  const scopedMissing = await getNotes(sql, { slug: "notes/control", graph: true });
  expect(scopedMissing.unavailable).toBeTruthy();
  expect(scopedMissing.page?.view.body).toContain("Synthetic control");
  expect(scopedMissing.pages.some(p => validDatedSlug(p.slug))).toBe(false);
  env.LOR_DATED_MODE = "git";
  env.LOR_DATED_PREFIX = "/synthetic/private-prefix";
  expect((await weeklyReview(sql, "2026-12-01")).note.destination).toBeNull();
  expect((await api("GET", "/pages/" + slug)).status).toBe(409);
  expect((await api("GET", "/pages/briefs/2026-12-01")).status).toBe(200);
  const scopedPartial = await getNotes(sql, { slug: "briefs/2026-12-01" });
  expect(scopedPartial.unavailable).toBeTruthy(); expect(scopedPartial.page?.view.body).toBe("Watch synthetic clouds.\n");
  env.LOR_DATED_REPOSITORY = repository; env.LOR_DATED_PREFIX = "Journal";
  await readPage(sql, slug);
  await w.beginSession(slug, 1, "synthetic-editor");
  const draft = "Synthetic saved external draft.\r\n"; await writeFile(file(), draft);
  expect((await put({ base: 1, body: "Synthetic browser draft" })).data.error.code).toBe("file-session");
  expect((await readPage(sql, slug)).body).toBe(original);
  await rename(repository, repository + "-offline");
  try {
    expect((await api("GET", "/day?date=2026-12-01")).status).toBe(409);
    const hidden = await getNotes(sql, { slug, graph: true });
    expect(hidden.unavailable).toBeTruthy(); expect(hidden.page).toBeNull();
    expect(hidden.pages.map(p => p.slug)).toEqual(["briefs/2026-12-01", "notes/control"]);
    expect(Object.keys(hidden.layout!)).toEqual(["briefs/2026-12-01", "notes/control"]);
    expect(hidden.pages.flatMap(p => p.links)).not.toContain(slug);
    const ordinary = await getNotes(sql, { slug: "notes/control", graph: true });
    expect(ordinary.page?.view.body).toContain("Synthetic control");
    expect(ordinary.page?.backlinks).toEqual([]);
    expect(ordinary.page?.missing).not.toContain(slug);
    expect(ordinary.page?.history).toHaveLength(1);
    expect((await getNotes(sql, { slug, version: 1 })).page).toBeNull();
    await updatePage(sql, { slug: "notes/control", base: 1, body: "Ordinary edit during outage", ...agent });
    expect((await getNotes(sql, { slug: "notes/control", version: 1 })).page?.view.body).toContain("Synthetic control");
    expect((await getNotes(sql, { slug: "notes/control" })).page?.view.body).toBe("Ordinary edit during outage");
    expect((await getNotes(sql, { slug: "briefs/2026-12-01" })).page?.view.body).toBe("Watch synthetic clouds.\n");
    await expect(getChanges(sql, new Date("2025-01-01"))).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await expect(getContext(sql)).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    const review = await weeklyReview(sql, "2026-12-01"); expect(review.note.unavailable).toBeTruthy();
    expect(await briefLine(sql, "2026-12-01")).toBe("Watch synthetic clouds.");
    const now = new Date("2026-12-01T18:00Z");
    expect((await deviceHome(now, { read: async () => null })).brief).toBe("Watch synthetic clouds.");
    expect((await wallOne(now))?.text).toBe("Watch synthetic clouds.");
    await updatePage(sql, { slug: "notes/control", base: 2, body: "Still ordinary", ...agent });
    expect((await api("GET", "/pages/notes/control")).status).toBe(200);
    expect((await put({ base: 1, body: "Synthetic browser second draft" })).status).toBe(409);
  } finally { await rename(repository + "-offline", repository); }
  expect(await readFile(file(), "utf8")).toBe(draft);
  await w.importFile(slug, 1, draft, fileDigest(draft), "external-draft");
  expect((await readPage(sql, slug)).body).toBe(draft);
  expect((await readPage(sql, slug)).via).toBe("file");
  await rename(file(), file() + "-missing");
  await mkdir(file()); // A non-regular destination cannot verify even the read projection.
  try {
    const ordinary = await getNotes(sql, { slug: "notes/control", graph: true });
    expect(ordinary.unavailable).toMatch(/unavailable/i);
    expect(ordinary.page?.view.body).toBe("Still ordinary");
    expect(ordinary.pages.some(p => validDatedSlug(p.slug))).toBe(false);
    expect((await getNotes(sql, { slug, version: 1 })).page).toBeNull();
    expect(await saveWeekNoteOutcome(sql, "2021-01-11", null, "Refused before publication", { via: "ui" }, "missing-file"))
      .toMatchObject({ status: "refused", code: "topic-writer-unavailable" });
  } finally { await rm(file(), { recursive: true }); await rename(file() + "-missing", file()); }
});

it("reconciles a post-publication loss at the ordinary client boundary without replaying append", async () => {
  const plan = await DatedWriter.inspect(options()); let fail = false;
  operator = await DatedWriter.activate({ ...options(), boundary: async (point, tx) => {
    if (fail && point === "after-projection") { fail = false; await tx!`SELECT 1/0`; }
  } }, plan.members, plan.pin, DATED_CONFIRMATION);
  detach = registerPageWriter(sql, operator, validDatedSlug); fail = true;
  expect((await put({ append: "Synthetic durable append", operation_id: "durable-append" })).data.error.code).toBe("publication-pending");
  expect((await readPage(sql, slug)).body).toContain("Synthetic durable append");
  expect((await put({ append: "Synthetic durable append", operation_id: "durable-append" })).data.error.code).toBe("already-published");
  expect((await pageHistory(sql, slug)).length).toBe(2);
  fail = true;
  expect(await saveWeekNoteOutcome(sql, "2021-01-11", null, "Pending week", { via: "ui" }, "pending-week"))
    .toMatchObject({ status: "pending", code: "publication-pending" });
  expect(await saveWeekNoteOutcome(sql, "2021-01-11", null, "Pending week", { via: "ui" }, "pending-week"))
    .toMatchObject({ status: "saved", version: 1 });
});

it("boots with jobs off, opens only an activated installation and refuses an old or reversed process", async () => {
  const boot = async (configured: boolean, settings: Record<string, string> = {}) => {
    const r = await exec(process.execPath, ["--import", "tsx", "tests/dated-writer/serving-worker.ts"], { env: {
      ...process.env, LOR_DATED_MODE: configured ? "git" : "", LOR_DATED_REPOSITORY: configured ? repository : "", LOR_DATED_PREFIX: configured ? "Journal" : "", ...settings,
    } });
    return JSON.parse(r.stdout.trim().split("\n").at(-1)!);
  };
  expect(await boot(false)).toMatchObject({ registered: false, installed: false, result: original });
  expect(await boot(true)).toMatchObject({ registered: false, installed: false, result: "topic-writer-unavailable" });
  for (const settings of [{ LOR_DATED_MODE: "off", LOR_DATED_PREFIX: "" }, { LOR_DATED_PREFIX: "Journal", LOR_DATED_MODE: "" }, { LOR_DATED_MODE: "git", LOR_DATED_PREFIX: "" }]) {
    expect(await boot(false, settings)).toMatchObject({ registered: false, installed: false, result: "topic-writer-unavailable", control: "Synthetic control [[days/2026-12-01]]." });
  }
  const w = await activate();
  expect(await boot(true)).toMatchObject({ registered: true, installed: true, result: original });
  expect(await boot(false)).toMatchObject({ registered: false, installed: true, result: "topic-writer-unavailable" });
  await w.reverse();
  expect(await boot(true)).toMatchObject({ registered: false, installed: true, result: "topic-writer-unavailable" });
  expect(await boot(false)).toMatchObject({ registered: false, installed: true, result: original });
});


it("keeps actual page consumers identical after restart and exact rebuild on the dedicated target", async () => {
  const w = await activate();
  await put({ base: 1, body: original + "Synthetic later edit.\n", operation_id: "rebuild-edit" });
  await saveWeekNote(sql, "2027-01-01", null, "Synthetic restored week", { via: "ui" }, "rebuild-week");
  const consume = async (db: typeof sql) => ({
    notes: await getNotes(db, { slug, graph: true }), page: await readPage(db, slug), old: await readPage(db, slug, 1),
    history: await pageHistory(db, slug), authors: await pageAuthors(db, slug),
    search: await search(db, { q: "Synthetic", in: ["page"] }),
    changes: (await getChanges(db, new Date("2025-01-01"))).results.filter(g => g.kind === "page"),
    recent: (await getContext(db)).recent_pages, brief: await briefLine(db, "2026-12-01"),
    week: (await weeklyReview(db, "2027-01-01", new Date("2027-01-04T18:00Z"))).note,
  });
  const expected = await consume(sql), snapshot = await sql.begin(tx => readSnapshot(tx));
  const baseline = (await w.status()).baseline!;
  await closeDatedServing(); await w.close(); operator = undefined;
  const targetUrl = process.env.LOR_DATED_TARGET_URL!;
  const cfg = localDatabase(targetUrl);
  if (targetUrl === url || !cfg.database.endsWith("_test")) throw Error("distinct disposable target required");
  const target = connect(targetUrl, 1); let targetChecked = false; let rebuilt: DatedWriter | undefined; let targetServing: ReturnType<typeof installPageServing> | undefined;
  try {
    await target.begin(tx => checkConnection(tx, cfg)); targetChecked = true;
    await target`DROP SCHEMA IF EXISTS lor_dated_writer CASCADE`; await target`DROP SCHEMA IF EXISTS lor_topic_trial CASCADE`;
    await target`TRUNCATE page, page_version`;
    // Preserve unrelated control rows exactly while the dated group is absent.
    for (const p of snapshot.pages.filter(p => !validDatedSlug(p.slug))) {
      await target`INSERT INTO page (id,slug,title,entity_id,intent_id,head_version,body,in_digest,created_at,updated_at)
        VALUES (${p.id},${p.slug},${p.title},${p.entity_id},${p.intent_id},${p.head_version},${p.body},${p.in_digest},${p.created_at},${p.updated_at})`;
      for (const v of snapshot.versions.filter(v => v.page_id === p.id)) {
        await target`INSERT INTO page_version (page_id,version,title,body,via,source_ref,note,created_at)
          VALUES (${v.page_id},${v.version},${v.title},${v.body},${v.via},${v.source_ref},${v.note},${v.created_at})`;
      }
    }
    rebuilt = await DatedWriter.rebuild({ ...options(), databaseUrl: targetUrl }, baseline, DATED_CONFIRMATION);
    targetServing = installPageServing(target, { ...env, DATABASE_URL: targetUrl });
    expect(await target.begin(tx => readSnapshot(tx))).toEqual(snapshot);
    expect(await consume(target)).toEqual(expected);
    await expect(updatePage(target, { slug, base: 1, body: original + "Synthetic later edit.\n", ...agent }, "rebuild-edit"))
      .rejects.toMatchObject({ code: "already-published", detail: { version: 2 } });
  } finally {
    await targetServing?.close(); await rebuilt?.close();
    if (targetChecked) { await target`DROP SCHEMA IF EXISTS lor_dated_writer CASCADE`; await target`TRUNCATE page, page_version`; }
    await target.end();
  }
  operator = await DatedWriter.open(options());
  expect(await consume(sql)).toEqual(expected);
});


it("refuses a missing database selection before consulting a pool or the vault", async () => {
  env.LOR_DATED_MODE = "git"; env.LOR_DATED_REPOSITORY = repository; env.LOR_DATED_PREFIX = "Journal";
  const previous = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  const begin = vi.spyOn(sql, "begin").mockImplementation(() => { throw Error("pool must not be consulted"); });
  try {
    await expect(initializeDatedServing()).rejects.toMatchObject({ code: "topic-writer-unavailable", message: "dated serving requires an explicit matching DATABASE_URL" });
    expect(begin).not.toHaveBeenCalled();
  } finally { process.env.DATABASE_URL = previous; begin.mockRestore(); }
});


it("rejects malformed dates and unsafe unknown create fields, keeps legacy context and ordinary callers", async () => {
  // Ordinary SQL installations retain their existing optional context contract.
  expect((await api("POST", "/pages", { slug: "notes/legacy", title: "Legacy", body: "ordinary", mail_id: "synthetic-mail", extra_context: true })).status).toBe(200);
  await activate();
  for (const malformed of ["days/2026-02-30", "days/2026-2-01", "weeks/2025-w53", "weeks/2026-w00", "days/note"]) {
    const r = await api("POST", "/pages", { slug: malformed, title: "Bad date", body: "must not exist" });
    expect(r).toMatchObject({ status: 400, data: { error: { code: "bad-input" } } });
    await expect(createPage(sql, { slug: malformed, title: "Bad", body: "bad", ...agent })).rejects.toHaveProperty("name", "BadInput");
  }
  const input = { slug: "days/2026-12-07", title: "Legacy context", body: "valid", mail_id: "synthetic-mail", entity_id: null, intent_id: null, note: null };
  for (const field of ["operationId", "bodyy", "entityId"]) {
    expect((await api("POST", "/pages", { ...input, [field]: "typo" })).status).toBe(400);
  }
  expect((await sql`SELECT count(*)::int AS n FROM page WHERE slug = ${input.slug}`)[0]!.n).toBe(0);
  expect((await api("POST", "/pages", input)).status).toBe(200);
  expect((await api("POST", "/pages", input)).data.error.code).toBe("page-exists");
  expect((await api("PUT", "/pages/" + input.slug, { base: 1, body: "legacy update", mail_id: "synthetic-mail" })).status).toBe(200);
  expect((await api("POST", "/pages", { slug: "notes/active-ordinary", title: "Ordinary", body: "valid", extra_context: true })).status).toBe(200);
});

it("translates dated guards on secondary pools while raw SQL and future dates stay protected", async () => {
  await activate();
  const other = connect(url, 1);
  try {
    await expect(updatePage(other, { slug, base: 1, body: "bypass", ...agent })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await expect(createPage(other, { slug: "days/2026-12-08", title: "Bypass", body: "bypass", ...agent })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await expect(other`UPDATE page SET body = 'bypass' WHERE slug = ${slug}`).rejects.toMatchObject({ code: "55000", message: "enrolled page requires the Git writer" });
    expect((await readPage(sql, slug)).body).toBe(original);
    expect(await other`SELECT slug FROM page WHERE slug = 'days/2026-12-08'`).toHaveLength(0);
  } finally { await other.end(); }
});

it("returns structured weekly refusals, then accepts corrected bytes after recovery", async () => {
  await activate();
  await rename(repository, repository + "-offline");
  try {
    expect(await saveWeekNoteOutcome(sql, "2021-01-11", null, "Old mistake", { via: "ui" }, "refused-attempt"))
      .toMatchObject({ status: "refused", code: "topic-writer-unavailable" });
  } finally { await rename(repository + "-offline", repository); }
  expect(await saveWeekNoteOutcome(sql, "2021-01-11", null, "Corrected draft", { via: "ui" }, "corrected-attempt"))
    .toMatchObject({ status: "saved", version: 1 });
  expect((await readPage(sql, "weeks/2021-w02")).body).toBe("Corrected draft");
  expect(await saveWeekNoteOutcome(sql, "2021-01-11", 2, "Stale", { via: "ui" }, "stale"))
    .toMatchObject({ status: "refused", code: "stale-base" });
});
