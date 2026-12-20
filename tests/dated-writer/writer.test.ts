import { execFile, fork } from "node:child_process";
import { once } from "node:events";
import { copyFile, mkdtemp, readFile, rm, writeFile, mkdir, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
const exec = promisify(execFile);
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DatedWriter, DATED_REF, DATED_CONFIRMATION, prepareDatedRepository, validDatedSlug, type DatedOptions } from "../../scripts/dated-writer.js";
import { fileDigest } from "../../scripts/dated-contract.js";
import { archiveGit as git, checkConnection, localDatabase, readSnapshot } from "../../scripts/page-archive.js";
import { createPage, updatePage, readPage, pageHistory, pageAuthors } from "../../src/server/memory/pages.js";
import { disposableFiles } from "./disposable-files.js";

const sourceUrl = process.env.LOR_DATED_SOURCE_URL ?? "", targetUrl = process.env.LOR_DATED_TARGET_URL ?? "";
const agent = { via: "agent" as const, sourceRef: "fictional-origin" };
const a = "00000000-0000-4000-8000-000000000011", b = "00000000-0000-4000-8000-000000000012";
const body = "# Fictional day\r\nSee [[briefs/2026-12-01]] and [[weeks/2026-w53]].";
let source: postgres.Sql, target: postgres.Sql, temp: string, repository: string, adapter: ReturnType<typeof disposableFiles>;
let handles: DatedWriter[] = [];
const workers: ReturnType<typeof fork>[] = [];
const snapshot = (db: postgres.Sql, ids?: string[]) => db.begin(tx => readSnapshot(tx, undefined, ids));
const opts = (extra: Partial<DatedOptions> = {}): DatedOptions => ({ databaseUrl: sourceUrl, repository, prefix: "Journal", files: adapter, ...extra });
async function track(promise: Promise<DatedWriter>) { const w = await promise; handles.push(w); return w; }
async function activate(extra: Partial<DatedOptions> = {}) {
  const config = opts(extra), plan = await DatedWriter.inspect(config);
  return track(DatedWriter.activate(config, plan.members, plan.pin, DATED_CONFIRMATION));
}
async function clean(db: postgres.Sql) {
  await db`DROP SCHEMA IF EXISTS lor_dated_writer CASCADE`;
  await db`DROP SCHEMA IF EXISTS lor_topic_trial CASCADE`;
  await db`TRUNCATE public.page, public.page_version`;
}
beforeAll(async () => {
  const src = localDatabase(sourceUrl), dst = localDatabase(targetUrl);
  if (!src.database.endsWith("_test") || !dst.database.endsWith("_test") || src.database === dst.database ||
    process.env.DATABASE_URL !== sourceUrl || process.env.LOR_TEST_DATABASE_URL !== sourceUrl ||
    process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1") throw new Error("explicit dedicated test databases and disabled jobs required");
  source = postgres({ ...src, max: 1, onnotice: () => {} }); target = postgres({ ...dst, max: 1, onnotice: () => {} });
  await source.begin(tx => checkConnection(tx, src)); await target.begin(tx => checkConnection(tx, dst));
});
beforeEach(async () => {
  await clean(source); await clean(target);
  temp = await mkdtemp(path.join(tmpdir(), "lor-dated-trial-")); repository = path.join(temp, "ordinary-vault");
  await mkdir(repository); await git(null, ["init", "--template=", "--initial-branch=editor", repository]);
  await prepareDatedRepository(repository, "Journal", DATED_CONFIRMATION);
  adapter = disposableFiles(path.join(temp, "file-step.json"));
  for (const [id, slug, title, content, head] of [
    [a, "days/2026-12-01", "Fictional day", body, 4], [b, "weeks/2026-w53", "Fictional week", "A fictional week.\n", 1],
  ] as const) {
    await source`INSERT INTO public.page (id, slug, title, body, head_version, created_at, updated_at)
      VALUES (${id}, ${slug}, ${title}, ${content}, ${head}, '2026-01-01T01:02:03.123456Z', '2026-01-02T04:05:06.654321Z')`;
    await source`INSERT INTO public.page_version (page_id, version, title, body, via, source_ref, note, created_at)
      VALUES (${id}, ${head}, ${title}, ${content}, 'agent', 'fictional-origin', '', '2026-01-02T04:05:06.654321Z')`;
    if (head === 4) await source`INSERT INTO public.page_version (page_id, version, title, body, via, source_ref, note, created_at)
      VALUES (${id}, 1, 'Early fictional day', 'Old fictional day.\r\n', 'seed', null, null, '2026-01-01T01:02:03.123456Z')`;
  }
  await createPage(source, { slug: "briefs/2026-12-01", title: "Morning brief", body: "Watch fictional clouds.\n", ...agent });
  await createPage(source, { slug: "notes/trailing/", title: "Unrelated", body: "[[days/2026-12-01]]\n", ...agent });
});
afterEach(async () => {
  for (const child of workers.splice(0)) if (child.exitCode === null && child.signalCode === null) {
    const exited = once(child, "exit"); child.kill("SIGKILL"); await exited;
  }
  for (const w of handles.splice(0)) await w.close();
  await clean(source); await clean(target); await rm(temp, { recursive: true, force: true });
});
afterAll(async () => { await source?.end(); await target?.end(); });

async function child(mode: string, point: string, input?: unknown, operation?: string) {
  const worker = fork(path.resolve("tests/dated-writer/worker.ts"), [mode], { execArgv: ["--import", import.meta.resolve("tsx")],
    env: { ...process.env, LOR_DATED_REPOSITORY: repository, LOR_DATED_ADAPTER: path.join(temp, "file-step.json"),
      LOR_DATED_POINT: point, LOR_DATED_INPUT: JSON.stringify(input), LOR_DATED_OPERATION: operation }, stdio: ["ignore", "pipe", "pipe", "ipc"] });
  workers.push(worker); let diagnostic = ""; worker.stderr!.on("data", b => { diagnostic += b; });
  await new Promise<void>((resolve, reject) => {
    worker.once("message", () => resolve()); worker.once("error", reject);
    worker.once("exit", code => { if (code) reject(new Error(diagnostic)); });
  });
  const exited = once(worker, "exit"); worker.kill("SIGKILL"); await exited;
}

describe("dated enrollment and reusable publisher", () => {
  it("validates real Gregorian days and ISO week years", () => {
    for (const slug of ["days/2024-02-29", "days/0001-01-01", "weeks/2020-w53", "weeks/2026-w53", "weeks/2027-w01"]) expect(validDatedSlug(slug), slug).toBe(true);
    for (const slug of ["days/2026-02-29", "days/0000-01-01", "days/2026-13-01", "weeks/2021-w53", "weeks/2026-w00", "days/2026-1-01"]) expect(validDatedSlug(slug), slug).toBe(false);
  });
  it("preflights read-only, pins enrollment, and preserves ordinary vault refs, HEAD, index and drafts", async () => {
    const repo = path.join(repository, ".git");
    await writeFile(path.join(repository, "draft.md"), "Fictional editor draft.\n");
    await git(repo, ["--work-tree=" + repository, "add", "draft.md"]);
    const tree = (await git(repo, ["write-tree"])).toString().trim();
    const commit = (await git(repo, ["commit-tree", tree], "Fictional editor base\n")).toString().trim();
    await git(repo, ["update-ref", "refs/heads/editor", commit]); await git(repo, ["update-ref", "refs/lor/capture", commit]);
    const index = await readFile(path.join(repo, "index")), before = await source`SELECT * FROM public.page WHERE id NOT IN (${a}, ${b}) ORDER BY slug`;
    const plan = await DatedWriter.inspect(opts());
    expect((await source`SELECT to_regnamespace('lor_dated_writer') AS schema`)[0]!.schema).toBe(null);
    await expect(DatedWriter.activate(opts(), plan.members, plan.pin, "yes")).rejects.toThrow("confirmation");
    await source`UPDATE public.page SET title = 'Changed' WHERE id = ${a}`;
    await source`UPDATE public.page_version SET title = 'Changed' WHERE page_id = ${a} AND version = 4`;
    await expect(DatedWriter.activate(opts(), plan.members, plan.pin, DATED_CONFIRMATION)).rejects.toThrow("pin");
    const writer = await activate(), status = await writer.status();
    expect(status.baseline).toMatch(/^[a-f0-9]{40}$/);
    await writer.update({ slug: "days/2026-12-01", base: 4, body: body + "\r\nLater fictional edit.", ...agent }, "later");
    expect(await readFile(path.join(repo, "index"))).toEqual(index);
    expect((await git(repo, ["rev-parse", "HEAD"])).toString().trim()).toBe(commit);
    expect((await git(repo, ["rev-parse", "refs/lor/capture"])).toString().trim()).toBe(commit);
    expect(await readFile(path.join(repository, "draft.md"), "utf8")).toBe("Fictional editor draft.\n");
    expect(await source`SELECT * FROM public.page WHERE id NOT IN (${a}, ${b}) ORDER BY slug`).toEqual(before);
  });
  it("refuses bad dates, digest members, subjects, conflicting destinations and symlink paths before guards", async () => {
    for (const change of ["slug = 'days/2026-02-30'", "in_digest = true"]) {
      await source.unsafe(`UPDATE public.page SET ${change} WHERE id = '${a}'`);
      await expect(DatedWriter.inspect(opts())).rejects.toThrow();
      await source`UPDATE public.page SET slug = 'days/2026-12-01', in_digest = false WHERE id = ${a}`;
    }
    await expect(activate({ files: undefined as never })).rejects.toThrow("adapter");
    await mkdir(path.join(repository, "Journal")); await symlink(temp, path.join(repository, "Journal/days"));
    await expect(DatedWriter.inspect(opts())).rejects.toThrow("ordinary");
    expect((await source`SELECT to_regnamespace('lor_dated_writer') AS schema`)[0]!.schema).toBe(null);
    await rm(path.join(repository, "Journal/days")); await mkdir(path.join(repository, "Journal/days"));
    await writeFile(path.join(repository, "Journal/days/2026-12-01.md"), "Unclaimed fictional draft");
    await expect(DatedWriter.inspect(opts())).rejects.toThrow("draft");
  });
  it("refuses entity and intent enrollment and first creates with subjects", async () => {
    const entity = "00000000-0000-4000-8000-000000000090", intent = "00000000-0000-4000-8000-000000000091";
    await source`INSERT INTO public.entity (id, kind, name) VALUES (${entity}, 'thing', 'Fictional telescope')`;
    await source`INSERT INTO public.intent (id, type, title) VALUES (${intent}, 'task', 'Fictional task')`;
    try {
      await source`UPDATE public.page SET entity_id = ${entity} WHERE id = ${a}`;
      await expect(DatedWriter.inspect(opts())).rejects.toThrow("unbound");
      await source`UPDATE public.page SET entity_id = null, intent_id = ${intent} WHERE id = ${a}`;
      await expect(DatedWriter.inspect(opts())).rejects.toThrow("unbound");
      await source`UPDATE public.page SET intent_id = null WHERE id = ${a}`;
      const writer = await activate();
      const input = { slug: "days/2027-01-01", title: "Fictional", body: "", ...agent };
      await expect(writer.create({ ...input, entityId: entity })).rejects.toThrow();
      await expect(writer.create({ ...input, intentId: intent })).rejects.toThrow();
      await expect(writer.update({ slug: "days/2026-12-01", base: 4, body, ...agent, in_digest: true } as never)).rejects.toThrow();
    } finally {
      await source`DELETE FROM public.entity WHERE id = ${entity}`; await source`DELETE FROM public.intent WHERE id = ${intent}`;
    }
  });
  it("serializes competing first creates and preserves legacy duplicate-slug refusal", async () => {
    const writer = await activate(), second = await track(DatedWriter.open(opts()));
    const input = { slug: "weeks/2027-w01", title: "Fictional week", body: "A first save.", ...agent };
    const results = await Promise.allSettled([writer.create(input), second.create({ ...input, body: "A competing first save." })]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find(r => r.status === "rejected")).toMatchObject({ reason: { code: "page-exists" } });
    expect(await pageHistory(source, input.slug)).toHaveLength(1);
  });
  it.each(["unclaimed date", "changed member slug"])("refuses to reinstall guards with %s", async fault => {
    const writer = await activate(), head = (await writer.status()).projected;
    await source`ALTER TABLE public.page DISABLE TRIGGER lor_dated_guard`;
    if (fault === "unclaimed date") {
      await source`ALTER TABLE public.page_version DISABLE TRIGGER lor_dated_guard`;
      await createPage(source, { slug: "days/2027-02-02", title: "Later day", body: "Keep this draft", ...agent });
      await source`ALTER TABLE public.page_version ENABLE TRIGGER lor_dated_guard`;
    } else {
      await source`UPDATE lor_dated_writer.member SET slug = 'days/2027-02-02' WHERE id = ${a}`;
    }
    await expect(DatedWriter.restoreGuards(opts(), DATED_CONFIRMATION)).rejects.toThrow(/membership/);
    const [guard] = await source`SELECT tgenabled FROM pg_trigger WHERE tgname = 'lor_dated_guard' AND tgrelid = 'public.page'::regclass`;
    expect(guard!.tgenabled).toBe("D");
    await source`ALTER TABLE public.page ENABLE TRIGGER lor_dated_guard`;
    await expect(DatedWriter.open(opts())).rejects.toThrow(/membership/);
    expect((await git(path.join(repository, ".git"), ["rev-parse", DATED_REF])).toString().trim()).toBe(head);
  });
  it("leaves files alone if the destination already contains writer control data", async () => {
    const calls: string[] = [];
    const files = { ...adapter, async preflight() { calls.push("preflight"); }, async install() { calls.push("install"); } };
    const plan = await DatedWriter.inspect(opts());
    await source`CREATE SCHEMA lor_dated_writer`;
    await expect(DatedWriter.inspect(opts({ files }))).rejects.toThrow(/ownership/);
    await expect(DatedWriter.activate(opts({ files }), plan.members, plan.pin, DATED_CONFIRMATION)).rejects.toThrow(/ownership/);
    await source`DROP SCHEMA lor_dated_writer`;
    const writer = await activate();
    await target`CREATE SCHEMA lor_dated_writer`;
    await expect(DatedWriter.rebuild(opts({ databaseUrl: targetUrl, files }), (await writer.status()).baseline!, DATED_CONFIRMATION)).rejects.toThrow(/ownership/);
    expect(calls).toEqual([]);
  });
  it("distinguishes a file session, a competing first save and a stale file import", async () => {
    const writer = await activate(), slug = "days/2026-12-01";
    await writer.beginSession(slug, 4, "session");
    const draft = "Draft on disk.";
    await adapter.draft(slug, draft);
    await expect(writer.update({ slug, base: 4, body: "Keep app text", ...agent })).rejects.toMatchObject({ code: "file-session" });
    await expect(writer.create({ slug, title: "Already there", body, ...agent })).rejects.toMatchObject({ code: "page-exists", detail: { existing: slug } });
    await expect(writer.importFile(slug, 1, draft, fileDigest(draft), "file")).rejects.toMatchObject({
      code: "stale-base", detail: { head_version: 4, head_body: body },
    });
    expect((await writer.status()).sessions).toHaveLength(1);
    expect((await writer.importFile(slug, 4, draft, fileDigest(draft), "file")).page.version).toBe(5);
  });
  it("rechecks the published head before recording a clean import that closes a session", async () => {
    let race = false, saved = "";
    const repo = path.join(repository, ".git");
    const writer = await activate({ boundary: async point => {
      if (race && point === "after-projection") {
        race = false;
        saved = (await git(repo, ["rev-parse", DATED_REF])).toString().trim();
        await git(repo, ["update-ref", DATED_REF, saved + "^", saved]);
      }
    } });
    const slug = "days/2026-12-01";
    await writer.beginSession(slug, 4, "session");
    const projected = (await writer.status()).projected;
    await adapter.draft(slug, body);
    race = true;
    await expect(writer.importFile(slug, 4, body, fileDigest(body), "unchanged")).rejects.toMatchObject({ code: "publication-pending" });
    expect((await source`SELECT projected FROM lor_dated_writer.control`)[0]!.projected).toBe(projected);
    await git(repo, ["update-ref", DATED_REF, saved, projected!]);
    expect((await writer.status()).sessions).toEqual([]);
    expect((await pageHistory(source, slug)).map(v => v.version)).toEqual([4, 1]);
  });
  it("checks commands, per-command options and exact import bytes before loading the adapter", async () => {
    const { datedPages } = await import("../../scripts/dated-pages.js");
    const adapterPath = path.join(temp, "tripwire.mjs");
    await writeFile(adapterPath, "throw new Error('unexpected adapter invocation')");
    const flags = ["--repository", repository, "--prefix", "Journal", "--adapter", adapterPath, "--database-url", sourceUrl];
    const file = path.join(temp, "draft.md"), slug = "days/2026-12-01";
    await writeFile(file, body);
    const args = ["--slug", slug, "--version", "4", "--digest", fileDigest(body), "--operation-id", "import"];
    for (const [command, ...bad] of [
      ["unknown"], ["status", "--file", file], ["edit"], ["release", "--slug", slug],
      ...["0", "2.5", "1e3", "-1", "NaN", "9007199254740992"].map(version => ["edit", "--slug", slug, "--version", version, "--session", "trial"]),
      ["import", ...args], ["import", ...args, "--file", file + ".missing"],
      ["import", ...args, "--file", file, "--extra", "value"],
    ]) {
      await expect(datedPages([command!, ...flags, ...bad])).rejects.toThrow(/command|--|ENOENT/);
    }
    await writeFile(file, body + " changed");
    await expect(datedPages(["import", ...flags, ...args, "--file", file])).rejects.toThrow(/digest/);
    await writeFile(file, Buffer.from([0xff]));
    await expect(datedPages(["import", ...flags, ...args, "--file", file])).rejects.toThrow(/UTF-8|utf-8|encoded data/);
  });
  it("restores the versioned guard schema from a SQL dump and explicitly reinstalls its public-table triggers", async () => {
    const writer = await activate(), baseline = (await writer.status()).baseline!;
    await writer.update({ slug: "days/2026-12-01", base: 4, body: "Fictional backed-up edit.\r\n", ...agent }, "backup-edit");
    const dump = path.join(temp, "guard-backup.sql");
    await exec("pg_dump", ["--dbname", sourceUrl, "--schema=lor_dated_writer", "--no-owner", "--no-acl", "--inserts", "--file", dump]);
    const restoredOptions = opts({ databaseUrl: targetUrl, files: disposableFiles(path.join(temp, "restore-guard-files.json")) });
    const rebuilt = await track(DatedWriter.rebuild(restoredOptions, baseline, DATED_CONFIRMATION));
    await target`DROP SCHEMA lor_dated_writer CASCADE`;
    await exec("psql", ["--dbname", targetUrl, "--no-psqlrc", "--set=ON_ERROR_STOP=1", "--file", dump]);
    await expect(DatedWriter.open(restoredOptions)).rejects.toThrow("guards");
    await DatedWriter.restoreGuards(restoredOptions, DATED_CONFIRMATION);
    const restored = await track(DatedWriter.open(restoredOptions));
    const ids = (await restored.status()).members.map(p => p.id);
    expect(await snapshot(target, ids)).toEqual(await snapshot(source, ids));
    await expect(updatePage(target, { slug: "days/2026-12-01", base: 5, body: "Bypass", ...agent })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await restored.reverse(); await DatedWriter.removeGuards(restoredOptions, DATED_CONFIRMATION);
    await DatedWriter.restoreGuards(restoredOptions, DATED_CONFIRMATION);
    expect((await target`SELECT active FROM lor_dated_writer.control`)[0]!.active).toBe(false);
    await expect(DatedWriter.open(restoredOptions)).rejects.toThrow("inactive");
    await updatePage(target, { slug: "days/2026-12-01", base: 5, body: "Ordinary writes after inactive restore.", ...agent });
  });
  it("guards existing and future dates without configuration, direct creates, history moves, truncates and digest changes", async () => {
    const writer = await activate();
    for (const query of [
      "INSERT INTO public.page (slug,title,body) VALUES ('days/2027-01-01','Bypass','')",
      "INSERT INTO public.page (slug,title,body) VALUES ('weeks/2027-w01','Bypass','')",
      "UPDATE public.page SET in_digest = true WHERE slug = 'days/2026-12-01'",
      "UPDATE public.page SET slug = 'notes/moved' WHERE slug = 'days/2026-12-01'",
      "UPDATE public.page SET slug = 'days/2027-01-01' WHERE slug = 'notes/trailing/'",
      "DELETE FROM public.page_version WHERE page_id = '00000000-0000-4000-8000-000000000011'",
      "UPDATE public.page_version SET page_id = '00000000-0000-4000-8000-000000000012' WHERE page_id = '00000000-0000-4000-8000-000000000011'",
      "TRUNCATE public.page, public.page_version",
    ]) await expect(source.unsafe(query)).rejects.toMatchObject({ code: "55000" });
    await expect(updatePage(source, { slug: "days/2026-12-01", base: 4, body: "Old client", ...agent })).rejects.toMatchObject({ code: "topic-writer-unavailable" });
    await updatePage(source, { slug: "briefs/2026-12-01", base: 1, body: "Watch fictional birds.\n", ...agent });
    await writer.ensureFresh();
    await source`ALTER TABLE public.page DISABLE TRIGGER lor_dated_guard`;
    await expect(DatedWriter.open(opts())).rejects.toThrow("guards");
    await DatedWriter.restoreGuards(opts(), DATED_CONFIRMATION);
    await track(DatedWriter.open(opts()));
    await expect(source`UPDATE public.page SET body = 'bypass restored guard' WHERE id = ${a}`).rejects.toMatchObject({ code: "55000" });
  });
  it("uses real create/update behavior, receipts, legacy duplicate refusal, sparse history and exact rebuild beside controls", async () => {
    const writer = await activate(), baseline = (await writer.status()).baseline!;
    const input = { slug: "days/2027-01-01", title: "New fictional day", body: "First fictional note.\r\n", ...agent };
    await writer.create(input, "create-day");
    await writer.update({ slug: input.slug, append: "A later fictional line.", ...agent }, "append");
    await expect(writer.create(input, "create-day")).rejects.toMatchObject({ code: "already-published", detail: { version: 1 } });
    await expect(writer.create({ ...input, body: "Other" }, "create-day")).rejects.toMatchObject({ code: "operation-id-reused" });
    await expect(writer.create(input)).rejects.toMatchObject({ code: "page-exists" });
    await expect(writer.create({ ...input, slug: "weeks/2021-w53" })).rejects.toThrow();
    await writer.create({ ...input, slug: "weeks/2027-w01" });
    const noOp = { slug: "days/2026-12-01", base: 4, body, ...agent };
    const head = (await writer.status()).projected;
    expect((await writer.update(noOp, "noop")).changed).toBe(false);
    expect((await writer.status()).projected).toBe(head);
    expect((await writer.update({ ...noOp, find: undefined, body: "Dry draft", dryRun: true }, "dry")).dry_run).toBe(true);
    expect((await writer.status()).projected).toBe(head);
    const files = disposableFiles(path.join(temp, "restored-files.json"));
    await createPage(target, { slug: "briefs/2026-12-01", title: "Control", body: "Keep this fictional brief.", ...agent });
    const control = await readPage(target, "briefs/2026-12-01");
    const rebuilt = await track(DatedWriter.rebuild(opts({ databaseUrl: targetUrl, files }), baseline, DATED_CONFIRMATION));
    const ids = (await writer.status()).members.map(p => p.id);
    expect(await snapshot(target, ids)).toEqual(await snapshot(source, ids));
    expect(await readPage(target, "briefs/2026-12-01")).toEqual(control);
    expect(await rebuilt.read(tx => pageHistory(tx, "days/2026-12-01"))).toEqual(await pageHistory(source, "days/2026-12-01"));
    expect(await rebuilt.read(tx => pageAuthors(tx, "days/2026-12-01"))).toEqual(await pageAuthors(source, "days/2026-12-01"));
    await expect(rebuilt.create(input, "create-day")).rejects.toMatchObject({ code: "already-published" });
    await rebuilt.reverse(); await rebuilt.teardown();
    expect((await target`SELECT active FROM lor_dated_writer.control`)[0]!.active).toBe(false);
  });
  it("persists file sessions across restart/rebuild, releases clean sessions without versions, and imports with file attribution", async () => {
    const writer = await activate(), baseline = (await writer.status()).baseline!;
    await writer.beginSession("days/2026-12-01", 4, "file-session");
    const reopened = await track(DatedWriter.open(opts()));
    expect((await reopened.status()).sessions).toEqual([{ id: "file-session", slug: "days/2026-12-01", version: 4, base: baseline }]);
    await expect(reopened.update({ slug: "days/2026-12-01", base: 4, body: "App draft", ...agent })).rejects.toThrow("session");
    const restored = await track(DatedWriter.rebuild(opts({ databaseUrl: targetUrl, files: disposableFiles(path.join(temp, "restored-files.json")) }), baseline, DATED_CONFIRMATION));
    expect((await restored.status()).sessions).toEqual((await reopened.status()).sessions);
    await reopened.endSession("days/2026-12-01", "file-session");
    expect((await pageHistory(source, "days/2026-12-01")).map(v => v.version)).toEqual([4, 1]);
    await reopened.beginSession("days/2026-12-01", 4, "file-session-2");
    const draft = "Saved fictional external draft.\r\n";
    await adapter.draft("days/2026-12-01", draft);
    const imported = await reopened.importFile("days/2026-12-01", 4, draft, fileDigest(draft), "file-import");
    expect(imported.page).toMatchObject({ via: "file", note: "file-edit", source_ref: "file-import", version: 5 });
    expect((await reopened.status()).sessions).toEqual([]);
    await reopened.update({ slug: "days/2026-12-01", base: 5, body: "Later app edit", ...agent }, "later-app");
    await expect(reopened.importFile("days/2026-12-01", 4, draft, fileDigest(draft), "file-import")).rejects.toMatchObject({ code: "already-published", detail: { version: 5 } });
  });
  it("requires file completion after Git publication and gates SQL acknowledgement until reconciled", async () => {
    let fail = false;
    const files = { ...adapter, async install(c: Parameters<typeof adapter.install>[0]) { if (fail) throw new Error("fictional file failure"); await adapter.install(c); } };
    const writer = await activate({ files }); fail = true;
    const update = { slug: "days/2026-12-01", base: 4, body: "Git published before file failure.\r\n", ...agent };
    await expect(writer.update(update, "failed-file")).rejects.toMatchObject({ code: "publication-pending" });
    expect((await readPage(source, update.slug)).version).toBe(4);
    let called = false;
    await expect(writer.read(async () => { called = true; })).rejects.toThrow("file failure"); expect(called).toBe(false);
    fail = false;
    const reopened = await track(DatedWriter.open(opts()));
    await reopened.update({ slug: update.slug, base: 5, body: "Intervening edit", ...agent }, "intervening");
    await expect(reopened.update(update, "failed-file")).rejects.toMatchObject({ code: "already-published", detail: { version: 5 } });
  });
  for (const point of ["before-ref", "after-journal", "after-ref", "after-files", "after-projection", "after-commit"]) {
    it(`recovers a first create after process loss at ${point}`, async () => {
      await activate();
      const input = { slug: "weeks/2027-w01", title: "Boundary week", body: "Fictional boundary.\r\n", ...agent };
      await child("create", point, input, "boundary-create");
      const reopened = await track(DatedWriter.open(opts()));
      if (point === "before-ref") await reopened.create(input, "boundary-create");
      else await expect(reopened.create(input, "boundary-create")).rejects.toMatchObject({ code: "already-published" });
      expect((await readPage(source, input.slug)).version).toBe(1);
      expect(await pageHistory(source, input.slug)).toHaveLength(1);
    });
  }
  for (const point of ["before-ref", "after-journal", "after-ref", "after-files"]) {
    it(`recovers explicit activation after process loss at ${point}`, async () => {
      await child("activate", point);
      const reopened = await track(DatedWriter.open(opts()));
      expect((await reopened.status()).members).toHaveLength(2);
      expect((await readPage(source, "days/2026-12-01")).body).toBe(body);
    });
  }
  it("refuses a dangling symbolic private ref before enrollment", async () => {
    const repo = path.join(repository, ".git");
    await git(repo, ["symbolic-ref", DATED_REF, "refs/heads/unborn-editor"]);
    await expect(DatedWriter.inspect(opts())).rejects.toThrow("symbolic");
    expect((await git(repo, ["symbolic-ref", DATED_REF])).toString().trim()).toBe("refs/heads/unborn-editor");
    expect((await source`SELECT to_regnamespace('lor_dated_writer') AS schema`)[0]!.schema).toBe(null);
  });
  it("refuses symbolic and foreign private heads while preserving their target, and reversed writers stay inactive", async () => {
    const writer = await activate(), baseline = (await writer.status()).baseline!, repo = path.join(repository, ".git");
    await git(repo, ["update-ref", "refs/lor/capture", baseline]);
    await git(repo, ["symbolic-ref", DATED_REF, "refs/lor/capture"]);
    await expect(writer.ensureFresh()).rejects.toThrow("symbolic");
    expect((await git(repo, ["rev-parse", "refs/lor/capture"])).toString().trim()).toBe(baseline);
    await git(repo, ["update-ref", "--no-deref", DATED_REF, baseline]);
    const tree = (await git(repo, ["rev-parse", `${baseline}^{tree}`])).toString().trim();
    const foreign = (await git(repo, ["commit-tree", tree, "-p", baseline], "Unexpected publication\n")).toString().trim();
    await git(repo, ["update-ref", DATED_REF, foreign]);
    await expect(writer.ensureFresh()).rejects.toThrow("outside");
    await git(repo, ["update-ref", DATED_REF, baseline]);
    await writer.update({ slug: "days/2026-12-01", base: 4, body: "Latest reversible edit", ...agent }, "before-reverse");
    const frozen = (await writer.status()).projected;
    await writer.reverse();
    await updatePage(source, { slug: "days/2026-12-01", base: 5, body: "Ordinary writer again", ...agent });
    await expect(writer.update({ slug: "days/2026-12-01", base: 5, body: "Stale process", ...agent })).rejects.toThrow("inactive");
    await expect(DatedWriter.open(opts())).rejects.toThrow("inactive");
    await writer.teardown();
    await expect(DatedWriter.open(opts())).rejects.toThrow();
    expect((await git(repo, ["rev-parse", DATED_REF])).toString().trim()).toBe(frozen);
  });
  it("runs explicit operator commands against an existing ordinary vault with a bound adapter module", async () => {
    const module = path.join(temp, "operator-adapter.mjs"), inventory = path.join(temp, "inventory.json");
    await writeFile(module, `import { disposableFiles } from ${JSON.stringify(pathToFileURL(path.resolve("tests/dated-writer/disposable-files.ts")).href)};\nexport function createDatedFiles() { return disposableFiles(${JSON.stringify(path.join(temp, "file-step.json"))}); }\n`);
    const args = ["--import", import.meta.resolve("tsx"), "scripts/dated-pages.ts"];
    const flags = ["--repository", repository, "--prefix", "Journal", "--adapter", module, "--database-url", sourceUrl];
    const inspected = JSON.parse((await exec(process.execPath, [...args, "inspect", ...flags])).stdout);
    await writeFile(inventory, JSON.stringify(inspected.members));
    await exec(process.execPath, [...args, "activate", ...flags, "--inventory", inventory, "--pin", inspected.pin, "--confirmation", DATED_CONFIRMATION]);
    const status = JSON.parse((await exec(process.execPath, [...args, "status", ...flags])).stdout);
    expect(status.members).toHaveLength(2);
    await exec(process.execPath, [...args, "reverse", ...flags]);
    await exec(process.execPath, [...args, "remove-guards", ...flags, "--confirmation", DATED_CONFIRMATION]);
    await expect(exec(process.execPath, [...args, "reconcile", ...flags])).rejects.toThrow();
  });
  it("rebuilds into a clean relocated Git target using a local bundle and copied installation marker", async () => {
    const writer = await activate(), baseline = (await writer.status()).baseline!, repo = path.join(repository, ".git");
    await writer.beginSession("days/2026-12-01", 4, "relocated-session");
    const bundle = path.join(temp, "dated.bundle"), destination = path.join(temp, "restored-vault");
    await git(repo, ["bundle", "create", bundle, DATED_REF]);
    await mkdir(destination); await git(null, ["init", "--template=", "--initial-branch=restored", destination]);
    await git(path.join(destination, ".git"), ["bundle", "unbundle", bundle]);
    const head = (await writer.status()).projected!;
    await git(path.join(destination, ".git"), ["update-ref", DATED_REF, head]);
    await copyFile(path.join(repo, "lor-dated-writer.json"), path.join(destination, ".git/lor-dated-writer.json"));
    const rebuilt = await track(DatedWriter.rebuild(opts({ databaseUrl: targetUrl, repository: destination,
      files: disposableFiles(path.join(temp, "relocated-files.json")) }), baseline, DATED_CONFIRMATION));
    expect((await rebuilt.status()).sessions).toEqual((await writer.status()).sessions);
    const ids = (await writer.status()).members.map(p => p.id);
    expect(await snapshot(target, ids)).toEqual(await snapshot(source, ids));
  });
  it("recovers a real SQL error after publication without rewriting unrelated pages", async () => {
    let fail = false;
    const writer = await activate({ boundary: async (point, tx) => { if (fail && point === "after-projection") await tx!`SELECT 1 / 0`; } });
    const unchanged = await source`SELECT id, xmin::text AS xmin FROM public.page WHERE id <> ${a}`;
    fail = true;
    const request = { slug: "days/2026-12-01", base: 4, body: "Fictional published SQL failure.\r\n", ...agent };
    await expect(writer.update(request, "sql-failure")).rejects.toMatchObject({ code: "publication-pending" });
    await expect(writer.ensureFresh()).rejects.toThrow();
    fail = false; await writer.ensureFresh();
    expect(await source`SELECT id, xmin::text AS xmin FROM public.page WHERE id <> ${a}`).toEqual(unchanged);
    await writer.update({ ...request, base: 5, body: "Later fictional save" }, "later-sql");
    await expect(writer.update(request, "sql-failure")).rejects.toMatchObject({ code: "already-published", detail: { version: 5 } });
  });
  it("measures 75 pages / 88 versions plus later edits and leaves unrelated row versions untouched", async () => {
    for (let i = 0; i < 73; i++) {
      const d = new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10);
      const p = await createPage(source, { slug: `days/${d}`, title: "Fictional measured day", body: `Fictional ${i}.\r\n` + "A fictional line.\n".repeat(100), ...agent });
      if (i < 12) await updatePage(source, { slug: p.slug, base: 1, body: p.body + "Later fictional version.\n", ...agent });
    }
    const started = performance.now(), writer = await activate(), enrollmentMs = performance.now() - started;
    const baseline = (await writer.status()).baseline!;
    const ids = (await writer.status()).members.map(p => p.id), before = await snapshot(source, ids);
    expect(before.pages).toHaveLength(75); expect(before.versions).toHaveLength(88);
    const versions = await source`SELECT id, xmin::text AS xmin FROM public.page WHERE id <> ${a}`;
    const reads = performance.now(); for (let i = 0; i < 10; i++) await writer.ensureFresh(); const readMs = (performance.now() - reads) / 10;
    const edits = performance.now(); for (let i = 0; i < 10; i++) await writer.update({ slug: "days/2026-12-01", base: 4 + i, body: `Measured later edit ${i}.\r\n`, ...agent }, `measured-${i}`); const editMs = (performance.now() - edits) / 10;
    expect(await source`SELECT id, xmin::text AS xmin FROM public.page WHERE id <> ${a}`).toEqual(versions);
    const restarted = performance.now(), reopened = await track(DatedWriter.open(opts())), restartMs = performance.now() - restarted;
    const restoredStart = performance.now();
    await track(DatedWriter.rebuild(opts({ databaseUrl: targetUrl, files: disposableFiles(path.join(temp, "measured-restore.json")) }), baseline, DATED_CONFIRMATION));
    const rebuildMs = performance.now() - restoredStart;
    expect(await snapshot(source, ids)).toEqual(await snapshot(target, ids)); await reopened.ensureFresh();
    console.log(JSON.stringify({ pages: 75, versions: 88, laterEdits: 10, enrollmentMs, readMs, editMs, restartMs, rebuildMs }));
    expect(readMs).toBeLessThan(2000); expect(editMs).toBeLessThan(3000); expect(restartMs).toBeLessThan(15000);
  });
});
