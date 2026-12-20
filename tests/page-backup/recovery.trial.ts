import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, writeFile, mkdir, readdir, rename, stat, chmod } from "node:fs/promises";
import path from "node:path";
import type postgres from "postgres";
import { beforeAll, afterAll, beforeEach, afterEach, it, expect, vi } from "vitest";
import { checkedDatabase, clean, fixture, agent, topicSlug, nestedSlug, daySlug } from "../installed-topic-writer/fixture.js";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION, FILE_RESOLUTION } from "../../scripts/installed-topic-writer.js";
import { DatedWriter } from "../../scripts/dated-writer.js";
import { createDatedFiles, datedFileStatus } from "../../scripts/dated-files.js";
import { readSnapshot, archiveGit as git, localDatabase } from "../../scripts/page-archive.js";
import { updatePage, readPage } from "../../src/server/memory/pages.js";
import { restorePageBackup, validatePageBackup, verifyPageBackup, RESTORE_CONFIRMATION } from "../../scripts/page-backup.js";
const offlineSource = vi.hoisted(() => ({ denied: false, connections: 0 }));
vi.mock("postgres", async original => {
  const actual = await original<{ default: typeof import("postgres") }>();
  return { ...actual, default: Object.assign((...args: unknown[]) => {
    if (offlineSource.denied) {
      offlineSource.connections++;
      const options = args[0] as { database?: string };
      if (typeof args[0] === "string" ? args[0].includes("/wiki_catalog_source_test?") : options.database === "wiki_catalog_source_test")
        throw Error("source SQL is unavailable during this restore");
    }
    return Reflect.apply(actual.default, undefined, args);
  }, actual.default) };
});
const exec = promisify(execFile), source = process.env.LOR_TOPIC_SOURCE_URL!, targetUrl = process.env.LOR_TOPIC_TARGET_URL!;
const node = process.execPath, entry = path.resolve("scripts/backup-postgres.sh"), cli = path.resolve("scripts/page-backup.mjs");
let db: postgres.Sql, target: postgres.Sql, f: Awaited<ReturnType<typeof fixture>>, home: string, out: string;
let handles: DatedWriter[] = [];
let migrationRows: postgres.RowList<postgres.Row[]>, originalSchema: string;
let migrationSequence: { last_value: string; is_called: boolean };
async function targetSchema() {
  const t = localDatabase(targetUrl);
  const result = await exec("pg_dump", ["--host", t.host, "--port", String(t.port), "--dbname", t.database, "--no-password",
    "--schema-only", "--no-owner", "--no-acl", "--schema=public", "--schema=drizzle"]);
  return result.stdout.replace(/^\\(?:un)?restrict .*\n/gm, "");
}
const snap = (sql: postgres.Sql) => sql.begin(tx => readSnapshot(tx));
const settings = () => ({ LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: f.options.repository, LOR_DATED_PREFIX: "Journal",
  LOR_TOPIC_MODE: "git", LOR_TOPIC_REPOSITORY: f.options.repository, LOR_TOPIC_PREFIX: "Wiki" });
function env(extra = {}) { return { PATH: process.env.PATH, HOME: home, PGHOST: process.env.PGHOST, DATABASE_URL: source, LOR_TEST_DATABASE_URL: source,
  LOR_ENV_FILE: "/dev/null", LOR_NO_JOBS: "1", LOR_TEST_SKIP_BOOT: "1", ...extra }; }
async function run(extra = {}) { return exec(entry, [], { env: env(extra), cwd: f.root }); }
async function activate(extra = {}) { const p = await Topic.inspect(f.options); const w = await Topic.activate({ ...f.options, ...extra }, p.members, p.pin, TOPIC_CONFIRMATION); handles.push(w); return w; }
async function capture(extra = {}) { const old = await readdir(out).catch(() => [] as string[]); expect((await run({ ...settings(), ...extra })).stdout).toBe("backup ok: matched set\n"); return path.join(out, (await readdir(out)).find(n => !old.includes(n))!); }
function restored(name = "restored") { return { databaseUrl: targetUrl, repository: path.join(f.root, name) }; }
async function emptyTarget() {
  await clean(target);
  const tables = await target`SELECT schemaname, tablename FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema')`;
  if (tables.length) await target.unsafe("TRUNCATE " + tables.map(t => '"' + t.schemaname + '"."' + t.tablename + '"').join(",") + " CASCADE");
}
beforeAll(async () => {
  db = await checkedDatabase(source); target = await checkedDatabase(targetUrl);
  migrationRows = await target`SELECT * FROM drizzle.__drizzle_migrations ORDER BY id`;
  migrationSequence = (await target<{ last_value: string; is_called: boolean }[]>`SELECT last_value::text, is_called FROM drizzle.__drizzle_migrations_id_seq`)[0]!;
  originalSchema = await targetSchema();
});
beforeEach(async () => { await clean(db); await db`DELETE FROM public.entity WHERE id = '00000000-0000-4000-8000-000000000099'`; await emptyTarget(); f = await fixture(db, source); home = path.join(f.root, "home"); await mkdir(home); out = path.join(home, ".local/share/life-on-rails/backup"); });
afterEach(async () => {
  for (const w of handles.splice(0)) await w.close(); await f?.close(); await clean(db);
  await db`DELETE FROM public.entity WHERE id = '00000000-0000-4000-8000-000000000099'`; await clean(target);
  // Restore provisioning evidence only on the exact unchanged schema from suite startup.
  expect(await targetSchema()).toBe(originalSchema);
  await target.begin(async tx => {
    await tx`TRUNCATE drizzle.__drizzle_migrations`;
    if (migrationRows.length) await tx`INSERT INTO drizzle.__drizzle_migrations ${tx(migrationRows)}`;
    await tx`SELECT setval('drizzle.__drizzle_migrations_id_seq', ${migrationSequence.last_value}::bigint, ${migrationSequence.is_called})`;
  });
  expect(await target`SELECT * FROM drizzle.__drizzle_migrations ORDER BY id`).toEqual(migrationRows);
});
afterAll(async () => { await db?.end(); await target?.end(); });
it("restores both sparse histories, lost-reply receipts, active journal session/draft and unrelated SQL without either source", async () => {
  const w = await activate();
  const request = { slug: topicSlug, base: 4, append: "Lost reply ☁\r\n", ...agent };
  await w.update(request, "lost-topic-reply");
  await f.dated.beginSession(daySlug, 4, "journal-draft-session");
  await writeFile(path.join(f.options.repository, "Journal", daySlug + ".md"), "Unimported journal draft 雪\r\n");
  await db`INSERT INTO public.entity (id, kind, name) VALUES ('00000000-0000-4000-8000-000000000099', 'person', 'Fictional witness')`;
  const unrelated = path.join(f.options.repository, "unrelated.md");
  await writeFile(unrelated, "Staged independent writing");
  await git(f.options.repository + "/.git", ["--work-tree=" + f.options.repository, "add", "unrelated.md"]);
  await writeFile(unrelated, "Unstaged independent writing"); const index = await readFile(f.options.repository + "/.git/index");
  const sql = await snap(db), files = await datedFileStatus(f.datedOptions), set = await capture();
  expect(await readFile(f.options.repository + "/.git/index")).toEqual(index);
  expect(await readFile(unrelated, "utf8")).toBe("Unstaged independent writing");
  expect(await verifyPageBackup(set)).toMatchObject({ format: "lor-page-backup-1" });
  await expect(verifyPageBackup(path.join(set, "dated"))).rejects.toThrow("complete matched set");
  await rename(f.options.repository, f.options.repository + "-offline");
  const options = restored(); offlineSource.denied = true; offlineSource.connections = 0;
  try { await restorePageBackup(set, options, RESTORE_CONFIRMATION); }
  finally { offlineSource.denied = false; }
  expect(offlineSource.connections).toBeGreaterThan(0);
  expect(await snap(target)).toEqual(sql);
  expect(await target`SELECT name FROM public.entity WHERE id = '00000000-0000-4000-8000-000000000099'`).toMatchObject([{ name: "Fictional witness" }]);
  expect(await validatePageBackup(set, options)).toMatchObject({ valid: true, topicActive: true });
  expect(await datedFileStatus({ ...options, prefix: "Journal" })).toEqual(files);
  expect((await git(options.repository + "/.git", ["--work-tree=" + options.repository, "status", "--porcelain"])).length).toBe(0);
  const rw = await Topic.open({ ...options, prefix: "Wiki" }); handles.push(rw);
  await expect(rw.update(request, "lost-topic-reply")).rejects.toMatchObject({ code: "already-published" });
  expect(await snap(target)).toEqual(sql);
  await rw.update({ slug: topicSlug, base: 5, body: "Fresh recovered save", ...agent }, "fresh-recovered-save");
  const dw = await DatedWriter.open({ ...options, prefix: "Journal", files: createDatedFiles({ ...options, prefix: "Journal" }) }); handles.push(dw);
  expect((await dw.status()).sessions).toMatchObject([{ id: "journal-draft-session" }]);
});
it.each(["after-journal", "after-ref", "after-displace", "after-link"])("captures pending topic publication at %s, including candidates and recovery bytes", async point => {
  let armed = false;
  const w = await activate({ boundary: async (p: string) => { if (armed && p === point) throw Error("Fictional interruption"); },
    fileBoundary: async (p: string) => { if (!armed) return; if (p === "before-displace" && point === "after-displace")
      await writeFile(path.join(f.options.repository, "Wiki", topicSlug + ".md"), "Displaced synthetic editor draft");
      if (p === point) throw Error("Fictional interruption"); } }); armed = true;
  const request = { slug: topicSlug, base: 4, body: "Pending topic body", ...agent };
  await expect(w.update(request, "pending-receipt")).rejects.toMatchObject({ code: "publication-pending" });
  const set = await capture(), options = restored(); await rename(f.options.repository, f.options.repository + "-offline");
  await restorePageBackup(set, options, RESTORE_CONFIRMATION);
  const opts = { ...options, prefix: "Wiki" }, status = await Topic.filesStatus(opts);
  if (status.state?.pending) await Topic.resolveFiles(opts, status.installation, status.observed, FILE_RESOLUTION);
  const rw = await Topic.open(opts); handles.push(rw);
  expect(await rw.read(tx => readPage(tx, topicSlug))).toMatchObject({ body: "Pending topic body", head_version: 5 });
  await expect(rw.update(request, "pending-receipt")).rejects.toMatchObject({ code: "already-published" });
  if (point === "after-displace") expect((await Topic.filesStatus(opts)).recovery.map(r => r.body)).toContain("Displaced synthetic editor draft");
});
it("relocates inactive topic control and preserves newer SQL without replaying frozen Git", async () => {
  const w = await activate(); await w.reverse(); await Topic.removeGuards(f.options, TOPIC_CONFIRMATION);
  await updatePage(db, { slug: nestedSlug, base: 4, body: "Newer authoritative SQL after reversal", ...agent });
  const set = await capture({ LOR_TOPIC_MODE: "off" }), sql = await snap(db), options = restored();
  await rename(f.options.repository, f.options.repository + "-offline"); await restorePageBackup(set, options, RESTORE_CONFIRMATION);
  expect(await snap(target)).toEqual(sql); expect(await validatePageBackup(set, options)).toMatchObject({ topicActive: false });
  expect(await target`SELECT repository, active FROM lor_topic_writer.control`).toMatchObject([{ repository: options.repository, active: false }]);
  await expect(Topic.open({ ...options, prefix: "Wiki" })).rejects.toThrow();
  await updatePage(target, { slug: nestedSlug, base: 5, body: "Another SQL edit", ...agent });
  expect(await readPage(target, nestedSlug)).toMatchObject({ body: "Another SQL edit" });
});
it("refuses missing, partial, wrong and disabled settings before and after reversal without changing prior backups", async () => {
  const w = await activate(); const set = await capture(), old = await readFile(path.join(set, "COMPLETE.json"));
  for (const inactive of [false, true]) {
    if (inactive) await w.reverse();
    const full = { ...settings(), LOR_TOPIC_MODE: inactive ? "off" : "git" };
    for (const config of [{}, { ...full, LOR_TOPIC_REPOSITORY: "" }, { ...full, LOR_TOPIC_PREFIX: "Other" },
      { ...full, LOR_TOPIC_MODE: "" }, { ...full, LOR_DATED_PREFIX: "" }, { ...full, LOR_TOPIC_MODE: inactive ? "git" : "off" }]) {
      const before = await readdir(out); await expect(run(config)).rejects.toThrow("backup refused"); expect(await readdir(out)).toEqual(before);
    }
  }
  expect(await readFile(path.join(set, "COMPLETE.json"))).toEqual(old);
});
it("rejects absent protection, altered candidates and artifact omissions without qualifying an incomplete set", async () => {
  await activate(); const set = await capture(), saved = await readFile(path.join(set, "COMPLETE.json"));
  const marker = path.join(f.options.repository, ".git/lor-topic-writer.json"), bytes = await readFile(marker), m = JSON.parse(bytes.toString());
  await writeFile(marker, JSON.stringify({ ...m, heads: ["f".repeat(40), ...m.heads] }));
  await expect(run(settings())).rejects.toThrow("backup refused"); await writeFile(marker, bytes);
  const exclude = path.join(f.options.repository, ".git/info/exclude"), rules = await readFile(exclude); await writeFile(exclude, "/Journal/days/\n");
  await expect(run(settings())).rejects.toThrow("backup refused"); await writeFile(exclude, rules);
  await rename(path.join(set, "topic.bundle"), path.join(set, "topic.bundle.missing")); await expect(verifyPageBackup(set)).rejects.toThrow();
  await rename(path.join(set, "topic.bundle.missing"), path.join(set, "topic.bundle"));
  await chmod(path.join(set, "topic-files.json"), 0o644); await expect(verifyPageBackup(set)).rejects.toThrow("private"); await chmod(path.join(set, "topic-files.json"), 0o600);
  expect(await readFile(path.join(set, "COMPLETE.json"))).toEqual(saved);
});
it("restores and validates an old dated-only set through the operator command, without topic files", async () => {
  const old = await run({ LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: f.options.repository, LOR_DATED_PREFIX: "Journal" });
  expect(old.stdout).toBe("backup ok: dated set\n"); const set = path.join(out, (await readdir(out))[0]!);
  const verify = await exec(node, [cli, "verify", "--source", set], { env: env() }); expect(verify.stdout).toBe("page backup verify ok\n");
  await rename(f.options.repository, f.options.repository + "-offline"); const options = restored();
  const args = ["--source", set, "--database-url", targetUrl, "--repository", options.repository];
  expect((await exec(node, [cli, "restore", ...args, "--confirmation", RESTORE_CONFIRMATION], { env: env() })).stdout).toBe("page backup restore ok\n");
  expect((await exec(node, [cli, "validate", ...args], { env: env() })).stdout).toBe("page backup validate ok\n");
  expect(await readPage(target, daySlug)).toMatchObject({ head_version: 4 });
});

async function gatedDump() {
  const bin = path.join(f.root, "gate-bin"), ready = path.join(f.root, "gate-ready"), release = path.join(f.root, "gate-release");
  await mkdir(bin); await exec("mkfifo", [ready, release]);
  await writeFile(path.join(bin, "pg_dump"), '#!/bin/bash\ngate=$(dirname "$0")/..\nprintf ready > "$gate/gate-ready"\nread -r signal < "$gate/gate-release"\nexec /usr/lib/postgresql/18/bin/pg_dump "$@"\n', { mode: 0o700 });
  return { env: { PATH: bin + ":" + process.env.PATH }, arrived: readFile(ready, "utf8"), release: () => writeFile(release, "go\n") };
}
it("takes both locks before dumping and orders queued journal/topic saves after the matched snapshot", async () => {
  const w = await activate();
  await db`INSERT INTO public.entity (id, kind, name) VALUES ('00000000-0000-4000-8000-000000000099', 'person', 'Before SQL snapshot')`;
  const sql = await snap(db), gate = await gatedDump(), running = run({ ...settings(), ...gate.env });
  await gate.arrived;
  const [locks] = await db.begin(tx => tx`SELECT pg_try_advisory_xact_lock(190027,1) AS topic, pg_try_advisory_xact_lock(190027,2) AS dated`);
  expect(locks).toMatchObject({ topic: false, dated: false });
  const topicEdit = w.update({ slug: topicSlug, base: 4, body: "Topic after capture", ...agent }, "queued-topic");
  const datedEdit = f.dated.update({ slug: daySlug, base: 4, body: "Journal after capture", ...agent }, "queued-journal");
  // This table is outside the publisher locks. Inventory and dump still share the earlier snapshot.
  await db`UPDATE public.entity SET name = 'After SQL snapshot' WHERE id = '00000000-0000-4000-8000-000000000099'`;
  await gate.release(); expect((await running).stdout).toBe("backup ok: matched set\n"); await topicEdit; await datedEdit;
  const set = path.join(out, (await readdir(out))[0]!); await restorePageBackup(set, restored(), RESTORE_CONFIRMATION);
  expect(await snap(target)).toEqual(sql);
  expect(await target`SELECT name FROM public.entity WHERE id = '00000000-0000-4000-8000-000000000099'`).toMatchObject([{ name: "Before SQL snapshot" }]);
  expect(await w.read(tx => readPage(tx, topicSlug))).toMatchObject({ body: "Topic after capture" });
  expect(await f.dated.read(tx => readPage(tx, daySlug))).toMatchObject({ body: "Journal after capture" });
});
it.each(["Journal", "Wiki"])("refuses a moving %s editor capture, retaining the previous complete set", async prefix => {
  await activate(); const good = await capture(), bytes = await readFile(path.join(good, "COMPLETE.json"));
  const gate = await gatedDump(), running = run({ ...settings(), ...gate.env });
  // Attach the rejection observer before releasing the FIFO.
  const result = running.then(() => "unexpected success", () => "refused"); await gate.arrived;
  await writeFile(path.join(f.options.repository, prefix, (prefix === "Wiki" ? topicSlug : daySlug) + ".md"), "New editor bytes after snapshot");
  await gate.release(); expect(await result).toBe("refused"); expect(await readFile(path.join(good, "COMPLETE.json"))).toEqual(bytes);
  const partial = path.join(out, (await readdir(out)).find(n => path.join(out, n) !== good)!);
  await expect(stat(path.join(partial, "COMPLETE.json"))).rejects.toMatchObject({ code: "ENOENT" });
});
it("recovers simultaneous dated/topic pending heads and preserves both unimported sessions", async () => {
  let armed = false;
  const boundary = async (p: string) => { if (armed && p === "after-ref") throw Error("Synthetic interruption"); };
  const w = await activate({ boundary });
  await w.beginSession(nestedSlug, 4, "topic-session"); await f.dated.beginSession(daySlug, 4, "journal-session");
  await writeFile(path.join(f.options.repository, "Wiki", nestedSlug + ".md"), "Unimported topic session draft");
  // Create a second journal date so its pending save is independent of the owned day draft.
  await f.dated.create({ slug: "days/2026-12-02", title: "Fictional second day", body: "Second day", ...agent }, "second-day");
  const dw = await DatedWriter.open({ ...f.datedOptions, boundary }); handles.push(dw); armed = true;
  const topicRequest = { slug: topicSlug, base: 4, body: "Pending topic", ...agent }, datedRequest = { slug: "days/2026-12-02", base: 1, body: "Pending journal", ...agent };
  await expect(w.update(topicRequest, "two-topic")).rejects.toMatchObject({ code: "publication-pending" });
  await expect(dw.update(datedRequest, "two-dated")).rejects.toMatchObject({ code: "publication-pending" });
  await writeFile(path.join(f.options.repository, "Journal", daySlug + ".md"), "Unimported journal session draft");
  const set = await capture(), options = restored(); await rename(f.options.repository, f.options.repository + "-offline");
  await restorePageBackup(set, options, RESTORE_CONFIRMATION);
  const rw = await Topic.open({ ...options, prefix: "Wiki" }); handles.push(rw);
  const rd = await DatedWriter.open({ ...options, prefix: "Journal", files: createDatedFiles({ ...options, prefix: "Journal" }) }); handles.push(rd);
  await expect(rw.update(topicRequest, "two-topic")).rejects.toMatchObject({ code: "already-published" });
  await expect(rd.update(datedRequest, "two-dated")).rejects.toMatchObject({ code: "already-published" });
  expect((await rw.status()).sessions).toMatchObject([{ id: "topic-session" }]); expect((await rd.status()).sessions).toMatchObject([{ id: "journal-session" }]);
  expect(await readFile(path.join(options.repository, "Wiki", nestedSlug + ".md"), "utf8")).toBe("Unimported topic session draft");
  expect(await readFile(path.join(options.repository, "Journal", daySlug + ".md"), "utf8")).toBe("Unimported journal session draft");
  await rw.update({ slug: topicSlug, base: 5, body: "Topic saved again after recovery", ...agent }, "topic-after-recovery");
  await rd.update({ slug: "days/2026-12-02", base: 2, body: "Journal saved again after recovery", ...agent }, "dated-after-recovery");
});
it("loads both groups from the service env file and gives explicit environment values precedence", async () => {
  await activate(); const file = path.join(home, "synthetic-env");
  await writeFile(file, Object.entries({ DATABASE_URL: source, ...settings() }).map(([k, v]) => k + "=" + v).join("\n"), { mode: 0o600 });
  expect((await run({ LOR_ENV_FILE: file })).stdout).toBe("backup ok: matched set\n");
  await expect(run({ LOR_ENV_FILE: file, LOR_TOPIC_PREFIX: "Wrong" })).rejects.toThrow("backup refused");
  const unit = await readFile(path.resolve("scripts/systemd/lor-backup.service"), "utf8"); expect(unit).toContain("scripts/backup-postgres.sh");
});
it("refuses a target with a forced row-security hidden row and preserves the row", async () => {
  await activate(); const set = await capture();
  await target`INSERT INTO public.entity (id, kind, name) VALUES ('00000000-0000-4000-8000-000000000098','person','Hidden synthetic row')`;
  await target`ALTER TABLE public.entity ENABLE ROW LEVEL SECURITY`; await target`ALTER TABLE public.entity FORCE ROW LEVEL SECURITY`;
  try {
    expect((await target`SELECT EXISTS (SELECT 1 FROM public.entity) AS occupied`)[0]!.occupied).toBe(false);
    await expect(restorePageBackup(set, restored(), RESTORE_CONFIRMATION)).rejects.toMatchObject({ code: "42501" });
    await expect(stat(restored().repository)).rejects.toMatchObject({ code: "ENOENT" });
  } finally { await target`ALTER TABLE public.entity NO FORCE ROW LEVEL SECURITY`; await target`ALTER TABLE public.entity DISABLE ROW LEVEL SECURITY`; }
  expect(await target`SELECT name FROM public.entity WHERE id = '00000000-0000-4000-8000-000000000098'`).toMatchObject([{ name: "Hidden synthetic row" }]);
  await target`DELETE FROM public.entity WHERE id = '00000000-0000-4000-8000-000000000098'`;
});
