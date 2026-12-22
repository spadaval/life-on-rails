import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, writeFile, mkdir, readdir, rename, stat, chmod, unlink, symlink } from "node:fs/promises";
import path from "node:path";
import type postgres from "postgres";
import { beforeAll, afterAll, beforeEach, afterEach, it, expect, vi } from "vitest";
import { checkedDatabase, clean, fixture, agent, topicSlug, nestedSlug, daySlug } from "../installed-topic-writer/fixture.js";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION, FILE_RESOLUTION } from "../../scripts/installed-topic-writer.js";
import { DatedWriter } from "../../scripts/dated-writer.js";
import { createDatedFiles, datedFileStatus } from "../../scripts/dated-files.js";
import { readSnapshot, archiveGit as git, localDatabase } from "../../scripts/page-archive.js";
import { fingerprint } from "../../scripts/dated-contract.js";
import { WriterGit } from "../../scripts/writer-git.js";
import { updatePage, readPage, pageHistory } from "../../src/server/memory/pages.js";
import { saveNote } from "../../src/server/memory/notes.js";
import { installPageServing } from "../../src/server/memory/pageServing.js";
import { restorePageBackup, validatePageBackup, verifyPageBackup, RESTORE_CONFIRMATION } from "../../scripts/page-backup.js";
import { provisioningSchema, requireRecoveryTargets } from "./targets.js";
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
requireRecoveryTargets(source, targetUrl, process.env.PGHOST);
const node = process.execPath, entry = path.resolve("scripts/backup-postgres.sh"), cli = path.resolve("scripts/page-backup.mjs");
let db: postgres.Sql, target: postgres.Sql, f: Awaited<ReturnType<typeof fixture>>, home: string, out: string;
let handles: DatedWriter[] = [];
let migrationRows: postgres.RowList<postgres.Row[]>, originalSchema: string;
let migrationSequence: { last_value: string; is_called: boolean };
async function targetSchema() {
  const t = localDatabase(targetUrl);
  const result = await exec("pg_dump", ["--host", t.host, "--port", String(t.port), "--dbname", t.database, "--no-password",
    "--schema-only", "--no-owner", "--no-acl", "--schema=public", "--schema=drizzle"]);
  return provisioningSchema(result.stdout);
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
it.each([
  ["lor_topic_writer", "control"], ["lor_topic_writer", "member"],
  ["lor_dated_writer", "control"], ["lor_dated_writer", "member"],
])("recovers %s missing %s on a separate copy, then saves both retained drafts once", async (schema, table) => {
  const topic = await activate();
  const requests = [
    { slug: topicSlug, base: 4, append: "Confirmed topic receipt 雪\n", ...agent },
    { slug: daySlug, base: 4, append: "Confirmed journal receipt 雪\n", ...agent },
  ];
  await topic.update(requests[0]!, "confirmed-topic");
  await f.dated.update(requests[1]!, "confirmed-journal");
  const before = await snap(db), set = await capture();
  const originalControls = {
    topic: (await db`SELECT marker, baseline, projected FROM lor_topic_writer.control`)[0],
    dated: (await db`SELECT marker, baseline, projected FROM lor_dated_writer.control`)[0],
  };
  const healthy = schema === "lor_topic_writer" ? daySlug : topicSlug;
  const retained = [
    { slug: "notes/control", base: 4, body: "Latest retained ordinary draft 雪\n", operationId: "ordinary-attempt" },
    { slug: healthy, base: 5, body: `Latest retained ${healthy} draft 雪\n`, operationId: "retained-healthy" },
  ];
  const binding = installPageServing(db, { DATABASE_URL: source, ...settings() });
  try {
    await db.unsafe(`DROP TABLE ${schema}.${table}`);
    for (const draft of retained) {
      expect(await saveNote(db, draft)).toMatchObject({ status: "refused", code: "page-guard-damaged" });
      expect((await readPage(db, draft.slug)).body).not.toBe(draft.body);
    }
    expect(await snap(db)).toEqual(before);
    // A new capture cannot certify the damaged installation. Preserve the last good set.
    await expect(run(settings())).rejects.toThrow("backup refused");
    expect(await verifyPageBackup(set)).toMatchObject({ format: "lor-page-backup-1" });
  } finally { await binding.close(); }
  await rename(f.options.repository, f.options.repository + "-offline");
  const options = restored("guard-recovery"); offlineSource.denied = true;
  try { await restorePageBackup(set, options, RESTORE_CONFIRMATION); }
  finally { offlineSource.denied = false; }
  expect(await validatePageBackup(set, options)).toMatchObject({ valid: true, topicActive: true });
  expect(await snap(target)).toEqual(before);
  expect(await target`SELECT marker, baseline, projected FROM lor_topic_writer.control`).toEqual([originalControls.topic]);
  expect(await target`SELECT marker, baseline, projected FROM lor_dated_writer.control`).toEqual([originalControls.dated]);
  expect(await db`SELECT to_regclass(${schema + '.' + table}) AS damaged`).toMatchObject([{ damaged: null }]);
  const rt = await Topic.open({ ...options, prefix: "Wiki" }); handles.push(rt);
  const rd = await DatedWriter.open({ ...options, prefix: "Journal", files: createDatedFiles({ ...options, prefix: "Journal" }) }); handles.push(rd);
  await expect(rt.update(requests[0]!, "confirmed-topic")).rejects.toMatchObject({ code: "already-published", detail: { version: 5 } });
  await expect(rd.update(requests[1]!, "confirmed-journal")).rejects.toMatchObject({ code: "already-published", detail: { version: 5 } });
  const recovered = installPageServing(target, { DATABASE_URL: targetUrl, ...settings(),
    LOR_TOPIC_REPOSITORY: options.repository, LOR_DATED_REPOSITORY: options.repository });
  try {
    for (const draft of retained) {
      const history = await pageHistory(target, draft.slug);
      expect(await saveNote(target, draft)).toMatchObject({ status: "saved", changed: true, version: draft.base + 1 });
      expect((await readPage(target, draft.slug)).body).toBe(draft.body);
      const retry = await saveNote(target, draft);
      expect(retry).toMatchObject(draft.slug === healthy ? { status: "saved", changed: false } : { status: "refused", code: "stale-base" });
      expect((await pageHistory(target, draft.slug)).length).toBe(history.length + 1);
    }
  } finally { await recovered.close(); }
});
it.each([["after-journal", topicSlug], ["after-ref", topicSlug], ["after-displace", topicSlug], ["after-link", topicSlug], ["after-displace", nestedSlug], ["after-prepare", nestedSlug], ["after-file-state", nestedSlug]])("captures pending topic publication at %s for %s, including candidates and recovery bytes", async (point, slug) => {
  let armed = false;
  const w = await activate({ boundary: async (p: string) => { if (armed && p === point) throw Error("Fictional interruption"); },
    fileBoundary: async (p: string) => { if (!armed) return; if (p === "before-displace" && point === "after-displace")
      await writeFile(path.join(f.options.repository, "Wiki", slug + ".md"), "Displaced synthetic editor draft");
      if (p === point) throw Error("Fictional interruption"); } }); armed = true;
  const request = { slug, base: 4, body: "Pending topic body", ...agent };
  await expect(w.update(request, "pending-receipt")).rejects.toMatchObject({ code: "publication-pending" });
  const set = await capture(), options = restored(); await rename(f.options.repository, f.options.repository + "-offline");
  await restorePageBackup(set, options, RESTORE_CONFIRMATION);
  const opts = { ...options, prefix: "Wiki" }, status = await Topic.filesStatus(opts);
  if (status.state?.pending) await Topic.resolveFiles(opts, status.installation, status.observed, FILE_RESOLUTION);
  const rw = await Topic.open(opts); handles.push(rw);
  expect(await rw.read(tx => readPage(tx, slug))).toMatchObject({ body: "Pending topic body", head_version: 5 });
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

// Rehash intentionally altered synthetic sets, so validation exercises invariants rather than checksums.
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
async function rewriteMetadata(set: string, mutate: (m: any) => void) {
  const file = path.join(set, "COMPLETE.json"), m = JSON.parse(await readFile(file, "utf8")); mutate(m); await writeFile(file, JSON.stringify(m));
}
async function rehash(set: string) {
  const m = JSON.parse(await readFile(path.join(set, "COMPLETE.json"), "utf8"));
  if (m.format === "lor-page-backup-1") await rehash(path.join(set, "dated"));
  if (m.format === 1) {
    const files = new Map<string, Buffer>((JSON.parse(await readFile(path.join(set, "files.json"), "utf8")) as [string, string][]).map(([n, b]) => [n, Buffer.from(b, "base64")]));
    m.capture = fingerprint({ revision: m.revision, files: [...files].map(([n, b]) => [n, b.toString("base64")]) });
  }
  for (const n of Object.keys(m.artifacts)) m.artifacts[n] = sha(await readFile(path.join(set, n)));
  await writeFile(path.join(set, "COMPLETE.json"), JSON.stringify(m));
}
async function alterFiles(set: string, topic: boolean, mutate: (files: Map<string, Buffer>) => void) {
  const matched = JSON.parse(await readFile(path.join(set, "COMPLETE.json"), "utf8")).format === "lor-page-backup-1";
  const file = path.join(set, topic ? "topic-files.json" : matched ? "dated/files.json" : "files.json");
  const files = new Map<string, Buffer>((JSON.parse(await readFile(file, "utf8")) as [string, string][]).map(([n, b]) => [n, Buffer.from(b, "base64")]));
  mutate(files); await writeFile(file, JSON.stringify([...files].map(([n, b]) => [n, b.toString("base64")]))); await rehash(set);
}
async function refusedBeforeTargets(set: string, options = restored()) {
  await expect(verifyPageBackup(set)).rejects.toThrow();
  await expect(restorePageBackup(set, options, RESTORE_CONFIRMATION)).rejects.toThrow();
  await expect(stat(options.repository)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await target`SELECT to_regnamespace('lor_dated_writer') AS dated, to_regnamespace('lor_topic_writer') AS topic`).toMatchObject([{ dated: null, topic: null }]);
  expect((await snap(target)).pages).toHaveLength(0);
}
it("restores recorded empty nested directories while preserving a missing visible file as a draft", async () => {
  await activate(); await unlink(path.join(f.options.repository, "Wiki", nestedSlug + ".md"));
  const set = await capture(), options = restored(); await rename(f.options.repository, f.options.repository + "-offline");
  await restorePageBackup(set, options, RESTORE_CONFIRMATION);
  expect((await Topic.filesStatus({ ...options, prefix: "Wiki" })).notes.find(n => n.slug === nestedSlug)?.status).toBe("missing");
  expect((await stat(path.join(options.repository, "Wiki/topics/maps"))).isDirectory()).toBe(true);
  const w = await Topic.open({ ...options, prefix: "Wiki" }); handles.push(w);
  await expect(w.update({ slug: nestedSlug, base: 4, body: "Must not erase deletion", ...agent }, "deleted-draft")).rejects.toMatchObject({ code: "file-draft" });
});
it("rejects absent topic mode off and contradictory inactive journal modes", async () => {
  const dated = { LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: f.options.repository, LOR_DATED_PREFIX: "Journal" };
  await expect(run({ ...dated, LOR_TOPIC_MODE: "off" })).rejects.toThrow("backup refused");
  await f.dated.reverse();
  for (const mode of ["", "git"]) await expect(run({ ...dated, LOR_DATED_MODE: mode })).rejects.toThrow("backup refused");
  // Existing topic installation also requires the inactive journal's explicit off mode.
  await f.dated.close();
});
it("requires explicit inactive dated mode with installed topics and refuses a trial vault", async () => {
  await activate(); await f.dated.reverse();
  await expect(run({ ...settings(), LOR_DATED_MODE: "" })).rejects.toThrow("backup refused");
  const set = await capture({ LOR_DATED_MODE: "off" }); expect(await verifyPageBackup(set)).toBeTruthy();
  await writeFile(path.join(f.options.repository, ".git/lor-topic-rehearsal"), "synthetic trial");
  await expect(run({ ...settings(), LOR_DATED_MODE: "off" })).rejects.toThrow("backup refused");
});
it("refuses missing SQL topic ownership when a published topic ref survives", async () => {
  const w = await activate(); await w.close(); await db`DROP SCHEMA lor_topic_writer CASCADE`;
  await expect(run({ LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: f.options.repository, LOR_DATED_PREFIX: "Journal" })).rejects.toThrow("backup refused");
});
it.each([false, true])("rejects missing, corrupt, inconsistent and stale file state for topic=%s before COMPLETE and offline restore", async topic => {
  const w = await activate(), group = topic ? "topic" : "dated", stateFile = `.git/lor-${group}-files/state.json`, file = path.join(f.options.repository, stateFile);
  const old = await readFile(file);
  await (topic ? w : f.dated).update({ slug: topic ? topicSlug : daySlug, base: 4, body: "New synchronized body", ...agent }, "new-sync");
  const current = await readFile(file), good = await capture();
  for (const bytes of [null, Buffer.from("{"), old, Buffer.from(JSON.stringify({ ...JSON.parse(current.toString()), synced: {} }))]) {
    if (bytes) await writeFile(file, bytes); else await unlink(file);
    await expect(run(settings())).rejects.toThrow("backup refused"); await writeFile(file, current);
    const saved = await readFile(path.join(good, topic ? "topic-files.json" : "dated/files.json"));
    await alterFiles(good, topic, files => { if (bytes) files.set(stateFile, bytes); else files.delete(stateFile); });
    await refusedBeforeTargets(good);
    await writeFile(path.join(good, topic ? "topic-files.json" : "dated/files.json"), saved); await rehash(good);
  }
});
it.each(["unrelated", "Wiki/topics/../escape", "Wiki/topics/maps", ".git"])("rejects unsafe or incomplete topic directory inventory: %s", async name => {
  await activate(); const set = await capture();
  await alterFiles(set, true, files => {
    const n = ".git/lor-topic-files/state.json", state = JSON.parse(files.get(n)!.toString());
    if (["Wiki/topics/maps", ".git"].includes(name)) delete state.directories[name]; else state.directories[name] = "1:2";
    files.set(n, Buffer.from(JSON.stringify(state)));
  });
  await refusedBeforeTargets(set);
});
it.each(["extra", "originDatabase", "gitIdentity"])("rejects a non-strict persisted topic marker: %s", async field => {
  await activate(); const set = await capture();
  await alterFiles(set, true, files => {
    const n = ".git/lor-topic-writer.json", marker = JSON.parse(files.get(n)!.toString()); marker[field] = "invalid"; files.set(n, Buffer.from(JSON.stringify(marker)));
  });
  await refusedBeforeTargets(set);
});
it.each(["inventory", "database", "control"])("requires consistent %s metadata before either restore target is written", async field => {
  await activate(); const set = await capture();
  await rewriteMetadata(set, m => { if (field === "inventory") delete m.inventory; else if (field === "database") m.database.database = "wiki_catalog_backup_test"; else delete m.topic.active; });
  await refusedBeforeTargets(set);
});
it("rejects a dump without its required ownership schema before writing either target", async () => {
  await activate(); const set = await capture(), t = localDatabase(source), dump = path.join(set, "dated/database.dump");
  await exec("pg_dump", ["--host", t.host, "--port", String(t.port), "--dbname", t.database, "--no-password", "--format=custom", "--no-owner", "--no-acl", "--exclude-schema=lor_topic_writer", "--file", dump]);
  await rehash(set); await refusedBeforeTargets(set);
});
it.each(["trigger", "function"])("rejects altered %s guards before rebinding either restored control", async kind => {
  await activate(); const set = await capture(), t = localDatabase(source), dump = path.join(set, "dated/database.dump");
  if (kind === "trigger") await db`ALTER TABLE public.page DISABLE TRIGGER lor_topic_guard`;
  else await db.unsafe("CREATE OR REPLACE FUNCTION lor_topic_writer.guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$");
  await exec("pg_dump", ["--host", t.host, "--port", String(t.port), "--dbname", t.database, "--no-password", "--format=custom", "--no-owner", "--no-acl", "--file", dump]);
  await rehash(set); const options = restored();
  await expect(restorePageBackup(set, options, RESTORE_CONFIRMATION)).rejects.toThrow("guards differ");
  expect(await target`SELECT repository FROM lor_dated_writer.control`).toMatchObject([{ repository: f.options.repository }]);
  expect(await target`SELECT repository FROM lor_topic_writer.control`).toMatchObject([{ repository: f.options.repository }]);
  expect(JSON.parse(await readFile(options.repository + "/.git/lor-topic-writer.json", "utf8")).repository).toBe(f.options.repository);
});
it("checks canonical fresh vault arguments without creating them and enforces the entire empty index", async () => {
  await activate(); const set = await capture(), options = restored();
  await symlink(f.root, path.join(f.root, "parent-alias"));
  for (const repository of [options.repository + "/", path.join(f.root, "parent-alias/restored")]) {
    await expect(restorePageBackup(set, { ...options, repository }, RESTORE_CONFIRMATION)).rejects.toThrow("canonical");
    await expect(stat(options.repository)).rejects.toMatchObject({ code: "ENOENT" });
  }
  await restorePageBackup(set, options, RESTORE_CONFIRMATION);
  await writeFile(path.join(options.repository, "stray.md"), "Synthetic staged unrelated file");
  await git(options.repository + "/.git", ["--work-tree=" + options.repository, "add", "stray.md"]);
  await expect(validatePageBackup(set, options)).rejects.toThrow("index is not empty");
});
it("accepts harmless topic preparation without a published topic ref and a fresh legacy vault at its lost path", async () => {
  const result = await run({ LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: f.options.repository, LOR_DATED_PREFIX: "Journal" });
  expect(result.stdout).toBe("backup ok: dated set\n"); const set = path.join(out, (await readdir(out))[0]!);
  await rename(f.options.repository, f.options.repository + "-offline");
  await restorePageBackup(set, { databaseUrl: targetUrl, repository: f.options.repository }, RESTORE_CONFIRMATION);
  expect(await readPage(target, daySlug)).toMatchObject({ head_version: 4 });
});
it("rejects a topic history that skips a head version, even with complete retained bodies", async () => {
  await activate(); const set = await capture(), repo = f.options.repository + "/.git", store = new WriterGit(repo);
  const markerPath = path.join(repo, "lor-topic-writer.json"), marker = JSON.parse(await readFile(markerPath, "utf8")), parent = marker.heads[0];
  const files = await store.files(parent), m = JSON.parse(files.get(".lor/manifest.json")!), p = m.pages.find((p: { slug: string }) => p.slug === topicSlug);
  const old = m.versions.find((v: { page_id: string; version: number }) => v.page_id === p.id && v.version === p.head_version);
  files.set(`.lor/history/${p.id}/${old.version}.md`, files.get(`Wiki/${topicSlug}.md`)!);
  p.head_version += 2; m.versions.push({ ...old, version: p.head_version }); m.parent = parent;
  files.set(".lor/manifest.json", JSON.stringify(m)); const tree = await store.tree(files);
  const candidate = (await git(repo, ["commit-tree", tree, "-p", parent], "Synthetic invalid version sequence\n")).toString().trim();
  marker.heads.push(candidate); await writeFile(markerPath, JSON.stringify(marker));
  await expect(run(settings())).rejects.toThrow("backup refused");
  const bundle = path.join(set, "replacement.bundle");
  await git(repo, ["bundle", "create", bundle, "refs/lor/topic-pages", candidate]); await chmod(bundle, 0o600); await rename(bundle, path.join(set, "topic.bundle"));
  await alterFiles(set, true, files => files.set(".git/lor-topic-writer.json", Buffer.from(JSON.stringify(marker))));
  await refusedBeforeTargets(set);
});
it("keeps the original deterministic inventory hash across cursor batches", async () => {
  await activate(); const prefix = randomUUID().slice(0, 24);
  await db`INSERT INTO public.entity (id, kind, name)
    SELECT (${prefix} || lpad(n::text, 12, '0'))::uuid, 'person', repeat('Fictional inventory text ', 100) || n::text FROM generate_series(1, 300) n`;
  try {
    const set = await capture(), m = JSON.parse(await readFile(path.join(set, "COMPLETE.json"), "utf8"));
    const rows = await db.begin(async tx => {
      await tx`SET LOCAL timezone = 'UTC'`;
      return tx`SELECT to_jsonb(r)::text AS row FROM public.entity r ORDER BY to_jsonb(r)::text COLLATE "C"`;
    });
    expect(m.inventory["public.entity"]).toBe(fingerprint(rows.map(r => r.row)));
    await restorePageBackup(set, restored(), RESTORE_CONFIRMATION);
    expect((await target`SELECT count(*)::int AS count FROM public.entity WHERE id::text LIKE ${prefix + '%'}`)[0]!.count).toBe(300);
  } finally {
    await db`DELETE FROM public.entity WHERE id::text LIKE ${prefix + '%'}`;
    await target`DELETE FROM public.entity WHERE id::text LIKE ${prefix + '%'}`;
  }
});
it.each(["revision", "expected", "target"])("rejects inconsistent pending file %s without discarding recovery copies", async field => {
  let armed = false;
  const w = await activate({ fileBoundary: async (p: string) => { if (armed && p === "after-prepare") throw Error("Synthetic pending file"); } });
  armed = true; await expect(w.update({ slug: nestedSlug, base: 4, body: "Pending nested target", ...agent }, "pending-state-check")).rejects.toMatchObject({ code: "publication-pending" });
  const set = await capture(), n = ".git/lor-topic-files/state.json", file = path.join(f.options.repository, n), state = JSON.parse(await readFile(file, "utf8"));
  state.pending[field] = "f".repeat(field === "revision" ? 40 : 64); const bytes = Buffer.from(JSON.stringify(state));
  await writeFile(file, bytes); await expect(run(settings())).rejects.toThrow("backup refused");
  await alterFiles(set, true, files => files.set(n, bytes)); await refusedBeforeTargets(set);
});
it("checks the original format-1 SQL marker before relocating its control", async () => {
  await run({ LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: f.options.repository, LOR_DATED_PREFIX: "Journal" });
  const set = path.join(out, (await readdir(out))[0]!);
  await alterFiles(set, false, files => {
    const n = ".git/lor-dated-writer.json", marker = JSON.parse(files.get(n)!.toString()); marker.id = randomUUID(); files.set(n, Buffer.from(JSON.stringify(marker)));
  });
  // Original dated metadata has no control/marker identity; only restored SQL can cross-check it.
  await expect(verifyPageBackup(set)).resolves.toBeTruthy();
  await expect(restorePageBackup(set, restored(), RESTORE_CONFIRMATION)).rejects.toThrow("marker");
  expect(await target`SELECT repository FROM lor_dated_writer.control`).toMatchObject([{ repository: f.options.repository }]);
});

it.each(["Journal/days", "Journal/weeks", "Wiki/topics/maps"])("refuses an unrestorable draft name before completing a set for %s", async folder => {
  const matched = !folder.endsWith("days");
  if (matched) await activate();
  const config = matched ? settings() : { LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: f.options.repository, LOR_DATED_PREFIX: "Journal" };
  const extra = path.join(f.options.repository, folder, "ideas\\notes.md");
  await mkdir(path.dirname(extra), { recursive: true });
  const body = "Preserve this extra draft.\n";
  await writeFile(extra, body);
  await expect(run(config)).rejects.toThrow("backup refused");
  expect(await readFile(extra, "utf8")).toBe(body);
  for (const name of await readdir(out).catch(() => [] as string[]))
    await expect(stat(path.join(out, name, "COMPLETE.json"))).rejects.toMatchObject({ code: "ENOENT" });
  const safe = "Ideas with 雪 and spaces.md";
  await rename(extra, path.join(path.dirname(extra), safe));
  const old = await readdir(out).catch(() => [] as string[]);
  const expected = matched ? "matched" : "dated";
  expect((await run(config)).stdout).toBe("backup ok: " + expected + " set\n");
  const set = path.join(out, (await readdir(out)).find(name => !old.includes(name))!);
  await verifyPageBackup(set);
  const options = restored();
  await restorePageBackup(set, options, RESTORE_CONFIRMATION);
  expect(await readFile(path.join(options.repository, folder, safe), "utf8")).toBe(body);
});

it("refuses an invalid UTF-8 filename that would alias another draft", async () => {
  const dir = path.join(f.options.repository, "Journal", "days");
  const raw = Buffer.concat([Buffer.from(dir + "/"), Buffer.from([255]), Buffer.from(".md")]);
  const decoded = path.join(dir, "\ufffd.md");
  await writeFile(raw, "First draft");
  await writeFile(decoded, "Independent draft");
  await expect(run({ LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: f.options.repository, LOR_DATED_PREFIX: "Journal" }))
    .rejects.toThrow("backup refused");
  expect(await readFile(raw, "utf8")).toBe("First draft");
  expect(await readFile(decoded, "utf8")).toBe("Independent draft");
});
