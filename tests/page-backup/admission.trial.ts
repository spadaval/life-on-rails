import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type postgres from "postgres";
import { beforeAll, afterAll, beforeEach, afterEach, it, expect, vi } from "vitest";
import { checkedDatabase, clean, fixture, topicSlug, daySlug, agent } from "../installed-topic-writer/fixture.js";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION, ADMISSION_CONFIRMATION, FILE_RESOLUTION, topicPath } from "../../scripts/installed-topic-writer.js";
import { DatedWriter } from "../../scripts/dated-writer.js";
import { createDatedFiles } from "../../scripts/dated-files.js";
import { createPage, updatePageInTransaction } from "../../src/server/memory/pages.js";
import { readSnapshot, localDatabase } from "../../scripts/page-archive.js";
import { restorePageBackup, verifyPageBackup, validatePageBackup, RESTORE_CONFIRMATION } from "../../scripts/page-backup.js";

import { requireBackupTargets } from "./targets.js";

const offline = vi.hoisted(() => ({ names: [] as string[], attempts: 0 }));
vi.mock("postgres", async original => {
  const actual = await original<{ default: typeof import("postgres") }>();
  return { ...actual, default: Object.assign((...args: unknown[]) => {
    const database = typeof args[0] === "string" ? new URL(args[0]).pathname.slice(1) : (args[0] as { database: string }).database;
    if (offline.names.includes(database)) { offline.attempts++; throw Error("fictional source SQL is offline"); }
    return Reflect.apply(actual.default, undefined, args);
  }, actual.default) };
});
// Change only the read-only inspection output to prove locale refusal without provisioning another cluster.
const locale = vi.hoisted(() => ({ mismatch: false }));
vi.mock("node:child_process", async original => {
  const actual = await original<typeof import("node:child_process")>();
  const { promisify } = await import("node:util"), run = promisify(actual.execFile), execFile = actual.execFile.bind(null);
  Object.defineProperty(execFile, promisify.custom, { value: async (...args: Parameters<typeof run>) => {
    const result = await run(...args);
    if (locale.mismatch && args[0] === "pg_restore" && args[1]?.includes("--use-list=/dev/null"))
      return { ...result, stdout: "CREATE DATABASE fiction WITH TEMPLATE=template0 ENCODING='SQL_ASCII' LOCALE_PROVIDER=libc LOCALE='C';\n" };
    return result;
  } });
  return { ...actual, execFile };
});
const exec = promisify(execFile), source = process.env.LOR_TOPIC_SOURCE_URL!, recovery = process.env.LOR_TOPIC_TARGET_URL!, backup = process.env.LOR_BACKUP_TARGET_URL!;
requireBackupTargets(source, recovery, backup, process.env.PGHOST);
const project = "projects/observatory", draft = "drafts/walks/coast";
const phoneReceipt = "00000000-0000-4000-8000-000000000021";
let db: postgres.Sql, target: postgres.Sql, spare: postgres.Sql, f: Awaited<ReturnType<typeof fixture>>, home: string;
let handles: DatedWriter[] = [];
let journals: { db: postgres.Sql; rows: postgres.RowList<postgres.Row[]>; sequence: { last_value: string; is_called: boolean }; schema: string }[] = [];
const options = (name = "restored", databaseUrl = recovery) => ({ databaseUrl, repository: path.join(f.root, name), prefix: "Wiki" });
const file = (slug: string, repository = f.options.repository) => path.join(repository, topicPath("Wiki", slug));
const snapshot = (sql: postgres.Sql) => sql.begin(tx => readSnapshot(tx));
async function schema(sql: postgres.Sql) {
  const tables = await sql`SELECT table_schema, table_name, column_name, data_type, is_generated, generation_expression FROM information_schema.columns WHERE table_schema IN ('public','drizzle') ORDER BY table_schema,table_name,ordinal_position`;
  return JSON.stringify(tables);
}
async function inventory(sql: postgres.Sql) {
  return sql.begin(async tx => {
    await tx`SET LOCAL timezone='UTC'`;
    const tables = await tx`SELECT schemaname,tablename FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema') ORDER BY schemaname,tablename`;
    const result: Record<string, unknown> = {};
    for (const t of tables) {
      const rows = await tx`SELECT to_jsonb(r) AS row FROM ${tx(t.schemaname + "." + t.tablename)} r ORDER BY to_jsonb(r)::text COLLATE "C"`;
      result[t.schemaname + "." + t.tablename] = rows.map(({row}) => {
        if (["lor_topic_writer.control", "lor_dated_writer.control"].includes(t.schemaname + "." + t.tablename)) {
          delete row.repository; delete row.database_identity;
        }
        return row;
      });
    }
    return result;
  });
}
async function empty(sql: postgres.Sql) {
  await clean(sql);
  const tables = await sql`SELECT schemaname,tablename FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema')`;
  if (tables.length) await sql.unsafe("TRUNCATE " + tables.map(t => '"' + t.schemaname + '"."' + t.tablename + '"').join(",") + " CASCADE");
}
async function run(databaseUrl = source, repository = f.options.repository, active = true, extra = {}) {
  return exec(path.resolve("scripts/backup-postgres.sh"), [], { cwd: f.root, env: {
    PATH: process.env.PATH, HOME: home, PGHOST: process.env.PGHOST, DATABASE_URL: databaseUrl,
    LOR_ENV_FILE: "/dev/null", LOR_NO_JOBS: "1", LOR_TEST_SKIP_BOOT: "1",
    LOR_TOPIC_MODE: active ? "git" : "off", LOR_TOPIC_REPOSITORY: repository, LOR_TOPIC_PREFIX: "Wiki",
    LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: repository, LOR_DATED_PREFIX: "Journal", ...extra,
  } });
}
const output = () => path.join(home, ".local/share/life-on-rails/backup");
async function capture(databaseUrl = source, repository = f.options.repository, active = true) {
  const old = await readdir(output()).catch(() => [] as string[]);
  expect((await run(databaseUrl, repository, active)).stdout).toBe("backup ok: matched set\n");
  return path.join(output(), (await readdir(output())).find(n => !old.includes(n))!);
}
async function approval(opts = f.options, sql = db, slug = project, operation = "reviewed-project") {
  const [p] = await sql`SELECT id,slug FROM public.page WHERE slug=${slug}`;
  return Topic.inspectAdmission(opts, [{ id: p!.id, slug, purpose: "authored-note" }], operation);
}
async function admit() { const a = await approval(); await Topic.approveAdmission(f.options, a, ADMISSION_CONFIRMATION); return a; }
async function metadata(set: string) { return JSON.parse(await readFile(path.join(set, "COMPLETE.json"), "utf8")); }
async function mutate(set: string, fn: (m: any) => void) { const m = await metadata(set); fn(m); await writeFile(path.join(set, "COMPLETE.json"), JSON.stringify(m)); }
async function refused(set: string) {
  const opts = options();
  await expect(verifyPageBackup(set)).rejects.toThrow();
  await expect(restorePageBackup(set, opts, RESTORE_CONFIRMATION)).rejects.toThrow();
  await expect(stat(opts.repository)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await target`SELECT count(*)::int AS n FROM public.page`).toMatchObject([{ n: 0 }]);
}
beforeAll(async () => {
  db = await checkedDatabase(source); target = await checkedDatabase(recovery); spare = await checkedDatabase(backup);
  for (const sql of [target, spare]) journals.push({ db: sql, rows: await sql`SELECT * FROM drizzle.__drizzle_migrations ORDER BY id`,
    sequence: (await sql<{last_value:string;is_called:boolean}[]>`SELECT last_value::text,is_called FROM drizzle.__drizzle_migrations_id_seq`)[0]!, schema: await schema(sql) });
});
beforeEach(async () => {
  await clean(db); await db`DELETE FROM public.note_receipt WHERE operation_id=${phoneReceipt}`; await empty(target); await empty(spare); f = await fixture(db, source);
  home = path.join(f.root, "home"); await mkdir(home, { mode: 0o700 });
  const p = await Topic.inspect(f.options); handles.push(await Topic.activate(f.options, p.members, p.pin, TOPIC_CONFIRMATION));
  await appendFile(f.options.repository + "/.git/info/exclude", "/Wiki/authored/\n");
  for (const slug of [project, draft]) {
    await createPage(db, { slug, title: slug, body: "Original fictional note 雪\r\n", ...agent });
    await db`UPDATE public.page SET head_version=4, updated_at='2026-01-02T04:05:06.654321Z' WHERE slug=${slug}`;
    await db`INSERT INTO public.page_version(page_id,version,title,body,via,source_ref,note,created_at)
      SELECT id,4,title,body,'agent','fictional-origin','sparse retained version','2026-01-02T04:05:06.654321Z' FROM public.page WHERE slug=${slug}`;
  }
});
afterEach(async () => {
  offline.names = []; locale.mismatch = false;
  for (const h of handles.splice(0)) await h.close(); await f?.close(); await clean(db); await db`DELETE FROM public.note_receipt WHERE operation_id=${phoneReceipt}`;
  for (const saved of journals) {
    await empty(saved.db); expect(await schema(saved.db)).toBe(saved.schema);
    if (saved.rows.length) await saved.db`INSERT INTO drizzle.__drizzle_migrations ${saved.db(saved.rows)}`;
    await saved.db`SELECT setval('drizzle.__drizzle_migrations_id_seq',${saved.sequence.last_value}::bigint,${saved.sequence.is_called})`;
    expect(await saved.db`SELECT * FROM drizzle.__drizzle_migrations ORDER BY id`).toEqual(saved.rows);
  }
});
afterAll(async () => { await db?.end(); await target?.end(); await spare?.end(); });

it("restores settled additions and an interrupted ordinary save without either source, then extends, reverses and preserves later SQL", async () => {
  const a = await admit();
  const ordinary = await Topic.open(f.options); handles.push(ordinary);
  await ordinary.beginSession(topicSlug, 4, "topic-draft-session");
  await writeFile(file(topicSlug), "Untouched independent topic draft\r\n");
  await f.dated.beginSession(daySlug, 4, "journal-session");
  await writeFile(path.join(f.options.repository, "Journal", daySlug + ".md"), "Journal session draft\r\n");
  const extra = "Wiki/authored/unrecognized/draft.txt", emptyDir = "Wiki/authored/unrecognized/empty";
  await mkdir(path.join(f.options.repository, emptyDir), { recursive: true });
  await writeFile(path.join(f.options.repository, extra), "Unrecognized saved draft\r\n");
  await ordinary.update({ slug: project, base: 4, append: "Confirmed edit\r\n", ...agent }, "confirmed-project");
  let armed = true;
  const interrupted = await Topic.open({ ...f.options, fileBoundary: async point => {
    if (armed && point === "before-displace") await writeFile(file(project), "Displaced editor draft\r\n");
    if (armed && point === "after-displace") { armed = false; throw Error("fictional interruption"); }
  } }); handles.push(interrupted);
  const request = { slug: project, base: 5, body: "Interrupted ordinary body\r\n", ...agent };
  await expect(interrupted.update(request, "interrupted-project")).rejects.toMatchObject({ code: "publication-pending" });
  await db`INSERT INTO public.note_receipt(operation_id,inbox_id,request_digest,accepted_version,accepted_at)
    VALUES (${phoneReceipt},${phoneReceipt},${"a".repeat(64)},7,'2026-01-02T04:05:06.654321Z')`;
  const sql = await snapshot(db), rows = await inventory(db), set = await capture();
  expect((await metadata(set)).format).toBe("lor-page-backup-2");
  expect((await metadata(set)).topic.format).toBe(3);
  expect((await metadata(set)).admission.records[0].approval).toEqual(a);
  await verifyPageBackup(set);
  await rename(f.options.repository, f.options.repository + "-offline"); offline.names = [localDatabase(source).database];
  const opts = options(); await restorePageBackup(set, opts, RESTORE_CONFIRMATION);
  expect(await snapshot(target)).toEqual(sql); expect(await inventory(target)).toEqual(rows);
  expect(await validatePageBackup(set, opts)).toMatchObject({ valid: true, topicActive: true });
  expect((await stat(path.join(opts.repository, emptyDir))).isDirectory()).toBe(true);
  expect(await readFile(path.join(opts.repository, extra), "utf8")).toBe("Unrecognized saved draft\r\n");
  expect(await readFile(file(topicSlug, opts.repository), "utf8")).toBe("Untouched independent topic draft\r\n");
  expect(await readFile(path.join(opts.repository, "Journal", daySlug + ".md"), "utf8")).toBe("Journal session draft\r\n");
  const state = await Topic.filesStatus(opts);
  expect(state.recovery.map(r => r.body)).toContain("Displaced editor draft\r\n");
  if (state.state?.pending) await Topic.resolveFiles(opts, state.installation, state.observed, FILE_RESOLUTION);
  const rw = await Topic.open(opts); handles.push(rw);
  await expect(rw.update(request, "interrupted-project")).rejects.toMatchObject({ code: "already-published", detail: { version: 6 } });
  expect((await rw.status()).sessions).toMatchObject([{ id: "topic-draft-session" }]);
  expect((await target`SELECT body,head_version FROM public.page WHERE slug=${project}`)[0]).toMatchObject({body:request.body,head_version:6});
  await expect(rw.update({ slug: project, base: 4, append: "Confirmed edit\r\n", ...agent }, "confirmed-project")).rejects.toMatchObject({ code: "already-published", detail: {version:5} });
  const second = await approval(opts, target, draft, "relocated-second-admission"); await Topic.approveAdmission(opts, second, ADMISSION_CONFIRMATION);
  // Preserve the recovered session draft explicitly before the operator closes it for reversal.
  await writeFile(path.join(opts.repository,"Wiki/authored/unrecognized/topic-session.txt"),await readFile(file(topicSlug,opts.repository)));
  const [published] = await target`SELECT body FROM public.page WHERE slug=${topicSlug}`;
  await writeFile(file(topicSlug,opts.repository),published!.body); await rw.endSession(topicSlug,"topic-draft-session");
  await rw.reverse(); await Topic.removeGuards(opts, TOPIC_CONFIRMATION);
  // Serving's temporary format-3 gate belongs to the separate integration item.
  // Exercise the ordinary SQL writer directly after ownership and guards are inactive.
  await target.begin(tx => updatePageInTransaction(tx, { slug: project, base: 6, body: "Authoritative SQL after enlarged reversal", ...agent }));
  const dated = await DatedWriter.open({ ...opts, prefix: "Journal", files: createDatedFiles({ ...opts, prefix: "Journal" }) }); handles.push(dated);
  expect((await dated.status()).sessions).toMatchObject([{ id: "journal-session" }]);
  const journalFile=path.join(opts.repository,"Journal",daySlug+".md");
  await writeFile(path.join(opts.repository,"Journal/days/session-draft.txt"),await readFile(journalFile));
  const [journalPublished]=await target`SELECT body FROM public.page WHERE slug=${daySlug}`;
  await writeFile(journalFile,journalPublished!.body); await dated.endSession(daySlug, "journal-session");
  await dated.update({ slug: daySlug, base: 4, body: "Later journal change", ...agent }, "later-journal");
  const laterRows = await inventory(target), laterSql = await snapshot(target), reversed = await capture(recovery, opts.repository, false);
  await rename(opts.repository, opts.repository + "-offline"); offline.names.push(localDatabase(recovery).database);
  const last = options("restored-again", backup); await restorePageBackup(reversed, last, RESTORE_CONFIRMATION);
  expect(await inventory(spare)).toEqual(laterRows); expect(await snapshot(spare)).toEqual(laterSql);
  expect(await validatePageBackup(reversed, last)).toMatchObject({valid:true,topicActive:false});
  await expect(Topic.open(last)).rejects.toThrow();
});

it("captures first cancellation and its authored drafts, refuses stale resume, and permits a fresh admission", async () => {
  const a = await approval();
  await expect(Topic.approveAdmission({ ...f.options, boundary: async p => { if(p === "after-reservation") throw Error("stopped"); } }, a, ADMISSION_CONFIRMATION)).rejects.toThrow("stopped");
  await Topic.cancelAdmission(f.options, a);
  const dir = "Wiki/authored/unrecognized/empty"; await mkdir(path.join(f.options.repository, dir), { recursive: true });
  await writeFile(path.join(f.options.repository, "Wiki/authored/unrecognized/draft.txt"), "Draft after first cancellation");
  const ordinary = await Topic.open(f.options); handles.push(ordinary);
  await ordinary.update({slug:topicSlug,base:4,body:"Ordinary save after cancellation",...agent},"post-cancel-save");
  const rows = await inventory(db), set = await capture();
  expect((await metadata(set)).admission.records).toMatchObject([{ child:null }]);
  await rename(f.options.repository, f.options.repository + "-offline"); offline.names = [localDatabase(source).database];
  const opts = options(); await restorePageBackup(set, opts, RESTORE_CONFIRMATION); expect(await inventory(target)).toEqual(rows);
  expect((await stat(path.join(opts.repository,dir))).isDirectory()).toBe(true);
  const exclude = opts.repository + "/.git/info/exclude", rules = await readFile(exclude,"utf8");
  expect(rules).toContain("/Wiki/authored/\n"); expect(rules).toContain("/Wiki/topics/\n");
  await writeFile(exclude,rules.replace("/Wiki/authored/\n","")); await expect(validatePageBackup(set,opts)).rejects.toThrow("exclusion"); await writeFile(exclude,rules);
  await expect(Topic.resumeAdmission(opts,a)).rejects.toThrow();
  const fresh = await approval(opts,target,project,"fresh-after-cancel"); await Topic.approveAdmission(opts,fresh,ADMISSION_CONFIRMATION);
  expect((await Topic.admissionStatus(opts)).format).toBe(3);
});

it("checks empty directory paths against the actual destination before writing", async () => {
  await admit();
  const extra = path.join("Wiki/authored", ...Array(4).fill("x".repeat(180)));
  await mkdir(path.join(f.options.repository, extra), { recursive: true });
  const set = await capture();
  expect((await metadata(set)).topicDirectories).toContain(extra);
  const parent = path.join(f.root, ...Array(16).fill("y".repeat(220)));
  await mkdir(parent, { recursive: true });
  const opts = options(path.relative(f.root, path.join(parent, "vault")));
  expect(Buffer.byteLength(path.join(opts.repository, extra))).toBeGreaterThanOrEqual(4096);
  expect(Buffer.byteLength(opts.repository)).toBeLessThan(3800);
  await expect(restorePageBackup(set, opts, RESTORE_CONFIRMATION)).rejects.toThrow("destination limit");
  await expect(stat(opts.repository)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await target`SELECT count(*)::int AS n FROM public.page`).toMatchObject([{ n: 0 }]);
});

it("requires a usable singleton key after cancellation on the source and restored copy", async () => {
  const a = await approval();
  await expect(Topic.approveAdmission({ ...f.options, boundary: async p => {
    if (p === "after-reservation") throw Error("stopped");
  } }, a, ADMISSION_CONFIRMATION)).rejects.toThrow("stopped");
  await Topic.cancelAdmission(f.options, a);
  const set = await capture(), prior = await readdir(output());
  const row = await db`SELECT * FROM lor_topic_writer.admission`;
  await db`ALTER TABLE lor_topic_writer.admission DROP CONSTRAINT admission_pkey`;
  expect(await db`SELECT * FROM lor_topic_writer.admission`).toEqual(row);
  await expect(run()).rejects.toThrow("backup refused");
  const after = await readdir(output());
  expect(prior.every(n => after.includes(n))).toBe(true);
  for (const name of after.filter(n => !prior.includes(n)))
    await expect(stat(path.join(output(), name, "COMPLETE.json"))).rejects.toMatchObject({ code: "ENOENT" });

  await rename(f.options.repository, f.options.repository + "-offline");
  offline.names = [localDatabase(source).database];
  const opts = options();
  await restorePageBackup(set, opts, RESTORE_CONFIRMATION);
  await target`ALTER TABLE lor_topic_writer.admission DROP CONSTRAINT admission_pkey`;
  await expect(validatePageBackup(set, opts)).rejects.toThrow("admission singleton key");
  await target`ALTER TABLE lor_topic_writer.admission ADD PRIMARY KEY (format)`;
  await expect(validatePageBackup(set, opts)).rejects.toThrow("admission singleton key");
  await target`ALTER TABLE lor_topic_writer.admission DROP CONSTRAINT admission_pkey`;
  await target`ALTER TABLE lor_topic_writer.admission ADD PRIMARY KEY (singleton) DEFERRABLE`;
  await expect(validatePageBackup(set, opts)).rejects.toThrow("admission singleton key");
  await target`ALTER TABLE lor_topic_writer.admission DROP CONSTRAINT admission_pkey`;
  await target`ALTER TABLE lor_topic_writer.admission ADD CONSTRAINT another_name PRIMARY KEY (singleton)`;
  await expect(validatePageBackup(set, opts)).resolves.toMatchObject({ valid: true });
});

it.each(["pending", "missing-evidence", "digest", "member", "constraint", "history", "directories", "unsafe-empty-directory", "exclusion"])("scheduled capture rejects %s without success or rotation", async kind => {
  const good = await capture(), complete = await readFile(path.join(good,"COMPLETE.json"));
  for(let n=0;n<8;n++) await writeFile(path.join(output(),`lor-20260101T00000${n}.dump`),"old dump");
  const old = await readdir(output());
  const a = await approval();
  if(kind === "pending") await expect(Topic.approveAdmission({...f.options,boundary:async p=>{if(p==="after-reservation") throw Error("stopped");}},a,ADMISSION_CONFIRMATION)).rejects.toThrow();
  else await Topic.approveAdmission(f.options,a,ADMISSION_CONFIRMATION);
  if(kind === "missing-evidence") await db`DELETE FROM lor_topic_writer.admission`;
  if(kind === "digest") await db`UPDATE lor_topic_writer.control SET admission_digest=${"0".repeat(64)}`;
  if(kind === "member") await db`DELETE FROM lor_topic_writer.member WHERE slug=${project}`;
  if(kind === "constraint") await db`ALTER TABLE lor_topic_writer.control DROP CONSTRAINT control_format_check`;
  if(kind === "history") { const marker=f.options.repository+"/.git/lor-topic-writer.json",m=JSON.parse(await readFile(marker,"utf8")); m.heads=["f".repeat(40)]; await writeFile(marker,JSON.stringify(m)); }
  if(kind === "directories") { const name=f.options.repository+"/.git/lor-topic-files/state.json",s=JSON.parse(await readFile(name,"utf8")); s.directories["unrelated"]="1:2"; await writeFile(name,JSON.stringify(s)); }
  if(kind === "unsafe-empty-directory") await mkdir(path.join(f.options.repository,"Wiki/authored/Unsafe"));
  if(kind === "exclusion") await writeFile(f.options.repository+"/.git/info/exclude","/Wiki/topics/\n/Journal/days/\n/Journal/weeks/\n");
  await expect(run()).rejects.toThrow("backup refused");
  expect(await readFile(path.join(good,"COMPLETE.json"))).toEqual(complete);
  const after=await readdir(output()); expect(old.every(n=>after.includes(n))).toBe(true);
  for(const name of after.filter(n=>!old.includes(n))) await expect(stat(path.join(output(),name,"COMPLETE.json"))).rejects.toMatchObject({code:"ENOENT"});
});

it.each(["format", "admission", "authority", "directories", "unsafe-directory", "unsafe-file", "disk-format"])("offline expanded verification rejects %s before either target changes", async kind => {
  await admit(); const set=await capture();
  if(kind === "format") await mutate(set,m=>{m.format="lor-page-backup-1";delete m.admission;delete m.topicDirectories;});
  if(kind === "admission") await mutate(set,m=>{delete m.admission;});
  if(kind === "authority") await mutate(set,m=>{m.admission.records[0].child="f".repeat(40);});
  if(kind === "directories") await mutate(set,m=>{m.topicDirectories=m.topicDirectories.filter((n:string)=>n!=="Wiki/authored/projects");});
  if(kind === "unsafe-directory") await mutate(set,m=>{m.topicDirectories.push("Wiki/authored/../escape");m.topicDirectories.sort();});
  if(kind === "unsafe-file" || kind === "disk-format") {
    const name=path.join(set,"topic-files.json"),entries=JSON.parse(await readFile(name,"utf8")) as [string,string][];
    if(kind === "unsafe-file") entries.push(["Wiki/authored/../../escape","ZGF0YQ=="]);
    else {const entry=entries.find(([n])=>n===".git/lor-topic-writer.json")!,m=JSON.parse(Buffer.from(entry[1],"base64").toString());m.format=3;entry[1]=Buffer.from(JSON.stringify(m)).toString("base64");}
    await writeFile(name,JSON.stringify(entries));await mutate(set,m=>{m.artifacts["topic-files.json"]=createHash("sha256").update(JSON.stringify(entries)).digest("hex");});
  }
  await refused(set);
});

it("rejects an occupied destination and a locale mismatch for a verified expanded set", async () => {
  await admit(); const set=await capture(),opts=options();
  await mkdir(opts.repository); await writeFile(path.join(opts.repository,"draft.md"),"Occupied draft");
  await expect(restorePageBackup(set,opts,RESTORE_CONFIRMATION)).rejects.toThrow();
  expect(await readFile(path.join(opts.repository,"draft.md"),"utf8")).toBe("Occupied draft");
  locale.mismatch=true; const fresh=options("mismatched-locale");
  await expect(restorePageBackup(set,fresh,RESTORE_CONFIRMATION)).rejects.toThrow("locale");
  await expect(stat(fresh.repository)).rejects.toMatchObject({code:"ENOENT"});
  expect(await target`SELECT count(*)::int AS n FROM public.page`).toMatchObject([{n:0}]);
});

it.each(["file", "empty-directory"])("rejects a moving expanded %s capture and retains all prior successes", async kind => {
  await admit(); const good=await capture(),saved=await readFile(path.join(good,"COMPLETE.json"));
  const bin=path.join(f.root,"gate-bin"),ready=path.join(f.root,"gate-ready"),release=path.join(f.root,"gate-release");
  await mkdir(bin); await exec("mkfifo",[ready,release]);
  await writeFile(path.join(bin,"pg_dump"),'#!/bin/bash\ngate=$(dirname "$0")/..\nprintf ready > "$gate/gate-ready"\nread -r signal < "$gate/gate-release"\nexec /usr/lib/postgresql/18/bin/pg_dump "$@"\n',{mode:0o700});
  const arrived=readFile(ready,"utf8"),running=run(source,f.options.repository,true,{PATH:bin+":"+process.env.PATH});
  const result=running.then(()=>"unexpected success",()=>"refused"); await arrived;
  try {
    await expect(db.begin(tx => tx`LOCK TABLE lor_topic_writer.admission IN ROW EXCLUSIVE MODE NOWAIT`))
      .rejects.toMatchObject({ code: "55P03" });
    if(kind==="file") await writeFile(file(project),"Moving authored editor draft");
    else await mkdir(path.join(f.options.repository,"Wiki/authored/unrecognized/empty"),{recursive:true});
  } finally {
    await writeFile(release,"go\n");
    await result;
  }
  expect(await result).toBe("refused");
  expect(await readFile(path.join(good,"COMPLETE.json"))).toEqual(saved);
  const partial=(await readdir(output())).find(n=>path.join(output(),n)!==good)!;
  await expect(stat(path.join(output(),partial,"COMPLETE.json"))).rejects.toMatchObject({code:"ENOENT"});
});
