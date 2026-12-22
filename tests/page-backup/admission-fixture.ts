import { execFile } from "node:child_process";
import { appendFile, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type postgres from "postgres";
import { beforeAll, afterAll, beforeEach, afterEach, expect, vi } from "vitest";
import { checkedDatabase, clean, fixture, agent } from "../installed-topic-writer/fixture.js";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION, ADMISSION_CONFIRMATION, topicPath } from "../../scripts/installed-topic-writer.js";
import { DatedWriter } from "../../scripts/dated-writer.js";
import { createPage } from "../../src/server/memory/pages.js";
import { readSnapshot } from "../../scripts/page-archive.js";
import { restorePageBackup, verifyPageBackup, RESTORE_CONFIRMATION } from "../../scripts/page-backup.js";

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
  expect(offline.attempts).toBe(0);
});
afterAll(async () => { await db?.end(); await target?.end(); await spare?.end(); });

export {
  source, recovery, backup, db, target, spare, f, handles, phoneReceipt, exec, project, draft,
  options, file, snapshot, inventory, run, output, capture, approval, admit, metadata, mutate, refused,
};
// Keep the mocked source unavailable across the entire restore and validation.
export const sources = offline;
export const inspectedLocale = locale;
