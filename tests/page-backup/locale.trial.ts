import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, rm, stat, readFile, readdir } from "node:fs/promises";
import { tmpdir, userInfo } from "node:os";
import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { beforeAll, afterAll, it, expect } from "vitest";
import { parseDumpLocale, checkRestoreLocale, PageBackupLocaleError } from "../../scripts/page-backup-locale.js";
import { restorePageBackup, verifyPageBackup, validatePageBackup, RESTORE_CONFIRMATION } from "../../scripts/page-backup.js";
import { backupPostgres } from "../../scripts/backup-postgres.js";
import { fingerprint } from "../../scripts/dated-contract.js";
import { checkedDatabase, fixture, clean } from "../installed-topic-writer/fixture.js";
import { InstalledTopicWriter, TOPIC_CONFIRMATION } from "../../scripts/installed-topic-writer.js";

const exec = promisify(execFile), owner = userInfo().username;
const previousHost = process.env.PGHOST, previousHome = process.env.HOME;
let root: string, socket: string, started = false, source: postgres.Sql, matching: postgres.Sql, differing: postgres.Sql;
const url = (name: string) => `postgres:///${name}?host=${socket}`;
function admin(args: string[]) { return exec("psql", ["-X", "--no-password", "--host", socket, "--username", "lor_locale_admin", "--dbname", "postgres", "--set", "ON_ERROR_STOP=1", ...args]); }
beforeAll(async () => {
  // The only provisioning/destruction here is inside a new owner-only directory.
  // Never use PGHOST, a serving database, or an existing cluster as the admin target.
  root = await mkdtemp(path.join(tmpdir(), "lor-backup-locale-"));
  expect((await stat(root)).mode & 0o077).toBe(0);
  socket = path.join(root, "socket"); await mkdir(socket, { mode: 0o700 });
  await exec("initdb", ["-D", path.join(root, "data"), "-U", "lor_locale_admin", "--auth-local=trust", "--auth-host=reject", "--encoding=UTF8", "--locale=C"]);
  await exec("pg_ctl", ["-D", path.join(root, "data"), "-l", path.join(root, "server.log"), "-o", `-c listen_addresses='' -c unix_socket_directories='${socket}'`, "-w", "start"]);
  started = true;
  await admin(["-c", `CREATE ROLE "${owner.replaceAll('"', '""')}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION`]);
  const definitions = [
    ["wiki_catalog_source_test", "ENCODING='UTF8' LOCALE_PROVIDER=libc LOCALE='C.UTF-8'"],
    ["wiki_catalog_recovery_test", "ENCODING='UTF8' LOCALE_PROVIDER=libc LOCALE='C.UTF-8'"],
    ["wiki_catalog_backup_test", "ENCODING='UTF8' LOCALE_PROVIDER=libc LOCALE='C'"],
    ["locale_split_test", "ENCODING='UTF8' LOCALE_PROVIDER=libc LC_COLLATE='C' LC_CTYPE='C.UTF-8'"],
    ["locale_builtin_test", "ENCODING='UTF8' LOCALE_PROVIDER=builtin BUILTIN_LOCALE='C.UTF-8'"],
    ["locale_icu_test", "ENCODING='UTF8' LOCALE_PROVIDER=icu ICU_LOCALE='und' ICU_RULES='&a < b'"],
    ["locale_ascii_test", "ENCODING='SQL_ASCII' LOCALE_PROVIDER=libc LOCALE='C'"],
  ];
  for (const [name, options] of definitions) await admin(["-c", `CREATE DATABASE ${name} OWNER "${owner.replaceAll('"', '""')}" TEMPLATE template0 ${options}`]);
  process.env.PGHOST = socket;
  process.env.HOME = path.join(root, "home"); await mkdir(process.env.HOME, { mode: 0o700 });
  source = await checkedDatabase(url("wiki_catalog_source_test"));
  matching = await checkedDatabase(url("wiki_catalog_recovery_test"));
  differing = await checkedDatabase(url("wiki_catalog_backup_test"));
  for (const db of [source, matching, differing]) {
    const [role] = await db`SELECT rolsuper, rolcreatedb FROM pg_roles WHERE rolname = current_user`;
    expect(role).toEqual({ rolsuper: false, rolcreatedb: false });
    await migrate(drizzle(db), { migrationsFolder: path.resolve("drizzle") });
  }
  // Use unwrapped clients so Drizzle cannot change postgres.js JSON serialization.
  await Promise.all([source.end(), matching.end(), differing.end()]);
  source = await checkedDatabase(url("wiki_catalog_source_test"));
  matching = await checkedDatabase(url("wiki_catalog_recovery_test"));
  differing = await checkedDatabase(url("wiki_catalog_backup_test"));
}, 30_000);
afterAll(async () => {
  try { await Promise.all([source?.end(), matching?.end(), differing?.end()]); }
  finally {
    if (previousHost === undefined) delete process.env.PGHOST; else process.env.PGHOST = previousHost;
    if (previousHome === undefined) delete process.env.HOME; else process.env.HOME = previousHome;
    if (started) await exec("pg_ctl", ["-D", path.join(root, "data"), "-m", "fast", "-w", "stop"]);
    if (root) await rm(root, { recursive: true, force: true });
  }
});

it("reads PG18 LOCALE, older split libc syntax and quoted literals without executing SQL", () => {
  const expected = { encoding: "UTF8", provider: "libc", collate: "C", ctype: "C", locale: null, rules: null };
  expect(parseDumpLocale("CREATE DATABASE fiction WITH TEMPLATE = template0 ENCODING = 'UTF8' LOCALE_PROVIDER = libc LOCALE = 'C';")).toEqual(expected);
  expect(parseDumpLocale('CREATE DATABASE "fiction" WITH TEMPLATE = template0 ENCODING = \'UTF8\' LC_COLLATE = \'C\' LC_CTYPE = \'C\';')).toEqual(expected);
  expect(parseDumpLocale("CREATE DATABASE fiction WITH TEMPLATE = template0 ENCODING = 'UTF8' LOCALE_PROVIDER = icu LOCALE = 'C' ICU_LOCALE = 'und' ICU_RULES = '&a < b; &x < ''y''';").rules).toBe("&a < b; &x < 'y'");
  for (const sql of ["", "CREATE DATABASE fiction;", "CREATE DATABASE fiction WITH TEMPLATE = template0 ENCODING = 'UTF8' LOCALE = 'C' LOCALE = 'C';",
    "CREATE DATABASE fiction WITH TEMPLATE = template0 ENCODING = 'UTF8' LOCALE_PROVIDER = future LOCALE = 'C';",
    "CREATE DATABASE fiction WITH TEMPLATE = template0 ENCODING = 'UTF8' LC_COLLATE = 'C';",
    "CREATE DATABASE fiction WITH TEMPLATE = template0 ENCODING = 'UTF8' LOCALE = 'C' ICU_LOCALE = 'und';",
    "CREATE DATABASE fiction WITH TEMPLATE = template0 ENCODING = 'UTF8' LOCALE = E'C';"])
    expect(() => parseDumpLocale(sql)).toThrow(PageBackupLocaleError);
});

async function dump(name: string) {
  const file = path.join(root, name + ".dump");
  await exec("pg_dump", ["--host", socket, "--username", owner, "--no-password", "--dbname", name, "--format=custom", "--no-owner", "--no-acl", "--file", file]);
  return file;
}
it("checks actual PG18 libc, builtin, ICU/rules and encoding metadata, and refuses stale target versions", async () => {
  for (const name of ["locale_split_test", "locale_builtin_test", "locale_icu_test", "locale_ascii_test"]) {
    const db = postgres({ host: socket, database: name, username: owner, max: 1, onnotice: () => {} });
    try {
      const file = await dump(name);
      await expect(checkRestoreLocale(file, db)).resolves.toBeUndefined();
      await expect(checkRestoreLocale(file, matching)).rejects.toThrow(PageBackupLocaleError);
    } finally { await db.end(); }
  }
  // Only our disposable cluster's admin can synthesize stale catalog metadata.
  const file = await dump("locale_icu_test");
  await admin(["-c", "UPDATE pg_database SET datcollversion = 'fictional-stale-version' WHERE datname = 'locale_icu_test'"]);
  const db = postgres({ host: socket, database: "locale_icu_test", username: owner, max: 1, onnotice: () => {} });
  try { await expect(checkRestoreLocale(file, db)).rejects.toThrow(PageBackupLocaleError); }
  finally { await db.end(); }
});

async function rows(db: postgres.Sql, table: "page" | "observation") {
  return db.begin(async tx => {
    await tx`SET LOCAL timezone = 'UTC'`;
    return [...await tx`SELECT to_jsonb(r)::text AS row FROM ${tx("public." + table)} r ORDER BY to_jsonb(r)::text COLLATE "C"`].map(r => r.row);
  });
}
async function empty(db: postgres.Sql) {
  await clean(db);
  const tables = await db`SELECT schemaname, tablename FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema')`;
  for (const t of tables) await db`TRUNCATE ${db(t.schemaname + "." + t.tablename)} CASCADE`;
}
it.each([false, true])("refuses a real C/UTF-8 search mismatch before writes and round-trips matching full rows, matched=%s", async matched => {
  await empty(source); await empty(matching); await empty(differing);
  const f = await fixture(source, url("wiki_catalog_source_test"));
  let topic: InstalledTopicWriter | undefined;
  try {
    // Both generated expressions depend on the database's character classification.
    const title = "Fictional Élodie", body = "Fictional café 雪";
    await source`INSERT INTO public.page (id, slug, title, body, head_version) VALUES ('00000000-0000-4000-8000-000000000088', 'notes/locale', ${title}, ${body}, 1)`;
    await source`INSERT INTO public.page_version (page_id, version, title, body, via)
      VALUES ('00000000-0000-4000-8000-000000000088', 1, ${title}, ${body}, 'agent')`;
    await source`INSERT INTO public.observation (id, t_start, device, source, title, payload)
      VALUES ('00000000-0000-4000-8000-000000000089', '2026-12-01T00:00:00.123456Z', 'fictional', 'agent', ${title}, ${source.json({ text: body })})`;
    const [savedPage] = await source`SELECT search::text AS search FROM page WHERE slug='notes/locale'`;
    const [savedObservation] = await source`SELECT search::text AS search FROM observation`;
    const c = await differing.begin(async tx => {
      await tx`INSERT INTO public.page (id, slug, title, body, head_version) VALUES ('00000000-0000-4000-8000-000000000088', 'notes/locale', ${title}, ${body}, 1)`;
      await tx`INSERT INTO public.page_version (page_id, version, title, body, via)
        VALUES ('00000000-0000-4000-8000-000000000088', 1, ${title}, ${body}, 'agent')`;
      await tx`INSERT INTO public.observation (id, t_start, device, source, title, payload)
        VALUES ('00000000-0000-4000-8000-000000000089', '2026-12-01T00:00:00.123456Z', 'fictional', 'agent', ${title}, ${tx.json({ text: body })})`;
      const [page] = await tx`SELECT search::text AS search FROM page WHERE slug='notes/locale'`;
      const [observation] = await tx`SELECT search::text AS search FROM observation`;
      await tx`TRUNCATE public.page, public.page_version, public.observation CASCADE`;
      return { page: page!.search, observation: observation!.search };
    });
    expect(savedPage!.search).not.toBe(c.page); expect(savedObservation!.search).not.toBe(c.observation);
    const config = { DATABASE_URL: url("wiki_catalog_source_test"), LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: f.options.repository, LOR_DATED_PREFIX: "Journal" };
    if (matched) {
      const plan = await InstalledTopicWriter.inspect(f.options);
      topic = await InstalledTopicWriter.activate(f.options, plan.members, plan.pin, TOPIC_CONFIRMATION);
    }
    const result = await backupPostgres({ ...config, ...(matched ? { LOR_TOPIC_MODE: "git", LOR_TOPIC_REPOSITORY: f.options.repository, LOR_TOPIC_PREFIX: "Wiki" } : {}) });
    expect(result).toBe(matched ? "matched set" : "dated set");
    const out = path.join(process.env.HOME!, ".local/share/life-on-rails/backup");
    const names = await readdir(out), set = path.join(out, names.find(n => n.endsWith(matched ? ".pages" : ".dated"))!);
    await verifyPageBackup(set);
    const repository = path.join(f.root, "refused-vault"), before = await rows(differing, "page");
    await expect(restorePageBackup(set, { databaseUrl: url("wiki_catalog_backup_test"), repository }, RESTORE_CONFIRMATION)).rejects.toThrow(PageBackupLocaleError);
    await expect(stat(repository)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await rows(differing, "page")).toEqual(before); expect(await rows(differing, "observation")).toEqual([]);
    expect(await differing`SELECT nspname FROM pg_namespace WHERE nspname LIKE 'lor_%'`).toEqual([]);
    // The operator emits only a fixed, useful diagnostic; never paths, SQL or text.
    const failure = await exec(process.execPath, [path.resolve("scripts/page-backup.mjs"), "restore", "--source", set,
      "--database-url", url("wiki_catalog_backup_test"), "--repository", repository, "--confirmation", RESTORE_CONFIRMATION]).catch(e => e);
    expect(failure.code).toBe(1); expect(failure.stdout).toBe("");
    expect(failure.stderr).toBe("page backup refused: dump encoding or locale is unsupported or differs from the target; inspect the trusted dump and provision a compatible empty database; see docs/page-backup.md\n");
    const expected = { page: await rows(source, "page"), observation: await rows(source, "observation") };
    const options = { databaseUrl: url("wiki_catalog_recovery_test"), repository: path.join(f.root, "recovered-vault") };
    await restorePageBackup(set, options, RESTORE_CONFIRMATION);
    expect(await validatePageBackup(set, options)).toMatchObject({ valid: true });
    expect(await rows(matching, "page")).toEqual(expected.page); expect(await rows(matching, "observation")).toEqual(expected.observation);
    if (matched) {
      const metadata = JSON.parse(await readFile(path.join(set, "COMPLETE.json"), "utf8"));
      expect(metadata.inventory["public.page"]).toBe(fingerprint(expected.page));
      expect(metadata.inventory["public.observation"]).toBe(fingerprint(expected.observation));
    }
  } finally { await topic?.close(); await f.close(); }
});
