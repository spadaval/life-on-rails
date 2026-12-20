import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, rm, stat, readFile, readdir } from "node:fs/promises";
import { tmpdir, userInfo } from "node:os";
import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { beforeAll, afterAll, it, expect, vi } from "vitest";
import { parseDumpLocale, checkRestoreLocale, PageBackupLocaleError } from "../../scripts/page-backup-locale.js";
import { restorePageBackup, verifyPageBackup, validatePageBackup, RESTORE_CONFIRMATION } from "../../scripts/page-backup.js";
import { backupPostgres } from "../../scripts/backup-postgres.js";
import { fingerprint } from "../../scripts/dated-contract.js";
import { checkedDatabase, fixture, clean } from "../installed-topic-writer/fixture.js";
import { InstalledTopicWriter, TOPIC_CONFIRMATION } from "../../scripts/installed-topic-writer.js";

// Only substitute the read-only metadata output, after the real local tool runs.
// This exercises fail-closed parsing through restore with otherwise intact sets.
const declarationOverride = vi.hoisted(() => ({ sql: undefined as string | undefined }));
vi.mock("node:child_process", async original => {
  const actual = await original<typeof import("node:child_process")>();
  const { promisify } = await import("node:util"), run = promisify(actual.execFile);
  const execFile = actual.execFile.bind(null);
  Object.defineProperty(execFile, promisify.custom, { value: async (...args: Parameters<typeof run>) => {
    const result = await run(...args);
    if (declarationOverride.sql !== undefined && args[0] === "pg_restore" && args[1]?.includes("--use-list=/dev/null"))
      return { ...result, stdout: declarationOverride.sql };
    return result;
  } });
  return { ...actual, execFile };
});

const exec = promisify(execFile), owner = userInfo().username;
const tablespaces = ["fictional_storage", "Fictional storage", 'Fictional "storage"'];
const identifier = (name: string) => '"' + name.replaceAll('"', '""') + '"';
const declaration = "CREATE DATABASE fiction WITH TEMPLATE = template0 ENCODING = 'UTF8' LOCALE_PROVIDER = libc LOCALE = 'C.UTF-8'";
const refusedDeclarations = [
  `${declaration} TABLESPACE = 'fictional_storage';`,
  `${declaration} TABLESPACE = "unfinished;`,
  `${declaration} TABLESPACE = "";`,
  `${declaration} TABLESPACE = 123;`,
  `${declaration} TABLESPACE = fictional_storage TABLESPACE = "other";`,
  `${declaration} LOCALE = 'C.UTF-8' TABLESPACE = fictional_storage;`,
  `${declaration} FUTURE_OPTION = 'unknown' TABLESPACE = fictional_storage;`,
  declaration.replace("'C.UTF-8'", '"C.UTF-8"') + " TABLESPACE = fictional_storage;",
  `${declaration} TABLESPACE = fictional_storage;\n${declaration};`,
];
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
  for (const name of [...tablespaces, "fictional$storage"]) {
    const raw = /^[a-z_][a-z0-9_$]*$/.test(name) ? name : identifier(name);
    expect(parseDumpLocale(`${declaration} TABLESPACE = ${raw};`)).toEqual({ ...expected, collate: "C.UTF-8", ctype: "C.UTF-8" });
  }
  for (const sql of refusedDeclarations) expect(() => parseDumpLocale(sql)).toThrow(PageBackupLocaleError);
});

async function dump(name: string) {
  const file = path.join(root, name + ".dump");
  await exec("pg_dump", ["--host", socket, "--username", owner, "--no-password", "--dbname", name, "--format=custom", "--no-owner", "--no-acl", "--file", file]);
  return file;
}
async function sourceStorage(name?: string) {
  await source.end();
  await admin(["-c", `ALTER DATABASE wiki_catalog_source_test SET TABLESPACE ${identifier(name ?? "pg_default")}`]);
  source = await checkedDatabase(url("wiki_catalog_source_test"));
}
it.each(tablespaces)("reads the actual PG18 database default TABLESPACE %s as storage metadata", async name => {
  const storage = await mkdtemp(path.join(root, "storage-"));
  await admin(["-c", `CREATE TABLESPACE ${identifier(name)} LOCATION '${storage.replaceAll("'", "''")}'`]);
  try {
    await sourceStorage(name);
    const file = await dump("wiki_catalog_source_test");
    const printed = await exec("pg_restore", ["--schema-only", "--create", "--file=-", "--use-list=/dev/null", file]);
    expect(printed.stdout).toContain(`TABLESPACE = ${name === tablespaces[0] ? name : identifier(name)};`);
    expect(parseDumpLocale(printed.stdout)).toEqual({ encoding: "UTF8", provider: "libc", collate: "C.UTF-8", ctype: "C.UTF-8", locale: null, rules: null });
    await expect(checkRestoreLocale(file, matching)).resolves.toBeUndefined();
  } finally {
    await sourceStorage();
    await admin(["-c", `DROP TABLESPACE ${identifier(name)}`]);
    await rm(storage, { recursive: true });
  }
});
it("checks actual PG18 libc, builtin, ICU/rules and encoding metadata, and refuses stale target versions", async () => {
  for (const name of ["locale_split_test", "locale_builtin_test", "locale_icu_test", "locale_ascii_test"]) {
    const db = postgres({ host: socket, database: name, username: owner, max: 1, onnotice: () => {} });
    try {
      const file = await dump(name);
      await expect(checkRestoreLocale(file, db)).resolves.toBeUndefined();
      await expect(checkRestoreLocale(file, matching)).rejects.toThrow(PageBackupLocaleError);
      if (name === "locale_icu_test") {
        const printed = await exec("pg_restore", ["--schema-only", "--create", "--file=-", "--use-list=/dev/null", file]);
        for (const sql of [printed.stdout.replace("ICU_LOCALE = 'und'", "ICU_LOCALE = 'en'"),
          printed.stdout.replace("ICU_RULES = '&a < b'", "ICU_RULES = '&a < c'")]) {
          expect(sql).not.toBe(printed.stdout);
          declarationOverride.sql = sql;
          await expect(checkRestoreLocale(file, db)).rejects.toThrow(PageBackupLocaleError);
        }
      }
    } finally { declarationOverride.sql = undefined; await db.end(); }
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
async function targetState(db: postgres.Sql) {
  const tables = await db`SELECT schemaname, tablename FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY schemaname, tablename`;
  const data = [];
  for (const t of tables) data.push([...await db`SELECT to_jsonb(r)::text AS row FROM ${db(t.schemaname + "." + t.tablename)} r ORDER BY to_jsonb(r)::text COLLATE "C"`]);
  return { tables: [...tables], data, schemas: [...await db`SELECT nspname FROM pg_namespace ORDER BY nspname`] };
}
it.each([false, true].flatMap(matched => tablespaces.map(tablespace => ({ matched, tablespace }))))(
  "refuses incompatible metadata before writes and restores ordinary storage, matched=$matched tablespace=$tablespace", async ({ matched, tablespace }) => {
  await empty(source); await empty(matching); await empty(differing);
  const storage = await mkdtemp(path.join(root, "storage-")), recovery = await mkdtemp(path.join(root, "recovery-"));
  await admin(["-c", `CREATE TABLESPACE ${identifier(tablespace)} LOCATION '${storage.replaceAll("'", "''")}'`]);
  let f: Awaited<ReturnType<typeof fixture>> | undefined, storageDropped = false;
  let topic: InstalledTopicWriter | undefined;
  try {
    await sourceStorage(tablespace);
    f = await fixture(source, url("wiki_catalog_source_test"));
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
    const out = path.join(process.env.HOME!, ".local/share/life-on-rails/backup"), previousSets = await readdir(out).catch(() => [] as string[]);
    const result = await backupPostgres({ ...config, ...(matched ? { LOR_TOPIC_MODE: "git", LOR_TOPIC_REPOSITORY: f.options.repository, LOR_TOPIC_PREFIX: "Wiki" } : {}) });
    expect(result).toBe(matched ? "matched set" : "dated set");
    const names = (await readdir(out)).filter(n => !previousSets.includes(n));
    expect(names).toHaveLength(1);
    const set = path.join(out, names[0]!);
    await verifyPageBackup(set);
    const expected = { page: await rows(source, "page"), observation: await rows(source, "observation") };
    // Remove the original vault and storage before recovery. No source tablespace
    // or location remains available, even on this disposable cluster.
    await topic?.close(); topic = undefined;
    await f.close(); f = undefined;
    await sourceStorage();
    await admin(["-c", `DROP TABLESPACE ${identifier(tablespace)}`]);
    storageDropped = true;
    await rm(storage, { recursive: true });
    expect(await matching`SELECT spcname FROM pg_tablespace WHERE spcname = ${tablespace}`).toEqual([]);
    expect(await matching`SELECT t.spcname FROM pg_database d JOIN pg_tablespace t ON t.oid = d.dattablespace WHERE d.datname = current_database()`).toEqual([{ spcname: "pg_default" }]);
    const repository = path.join(recovery, "refused-vault"), before = await rows(differing, "page");
    const beforeMatching = await targetState(matching), beforeDiffering = await targetState(differing);
    try {
      for (const sql of refusedDeclarations) {
        declarationOverride.sql = sql;
        for (const name of ["wiki_catalog_recovery_test", "wiki_catalog_backup_test"])
          await expect(restorePageBackup(set, { databaseUrl: url(name), repository }, RESTORE_CONFIRMATION)).rejects.toThrow(PageBackupLocaleError);
      }
      for (const sql of [
        declaration.replace("'UTF8'", "'SQL_ASCII'") + ";",
        declaration.replace("LOCALE_PROVIDER = libc", "LOCALE_PROVIDER = builtin") + " BUILTIN_LOCALE = 'C.UTF-8';",
        declaration.replace("'C.UTF-8'", "'C'") + ";",
        declaration.replace("LOCALE = 'C.UTF-8'", "LC_COLLATE = 'C' LC_CTYPE = 'C.UTF-8'") + ";",
        declaration.replace("LOCALE = 'C.UTF-8'", "LC_COLLATE = 'C.UTF-8' LC_CTYPE = 'C'") + ";",
        declaration.replace("LOCALE_PROVIDER = libc", "LOCALE_PROVIDER = icu") + " ICU_LOCALE = 'und' ICU_RULES = '&a < c';",
      ]) {
        declarationOverride.sql = sql;
        await expect(restorePageBackup(set, { databaseUrl: url("wiki_catalog_recovery_test"), repository }, RESTORE_CONFIRMATION)).rejects.toThrow(PageBackupLocaleError);
      }
    } finally { declarationOverride.sql = undefined; }
    const [version] = await matching`SELECT datcollversion FROM pg_database WHERE datname = current_database()`;
    try {
      await admin(["-c", "UPDATE pg_database SET datcollversion = 'fictional-stale-version' WHERE datname = 'wiki_catalog_recovery_test'"]);
      await expect(restorePageBackup(set, { databaseUrl: url("wiki_catalog_recovery_test"), repository }, RESTORE_CONFIRMATION)).rejects.toThrow(PageBackupLocaleError);
    } finally {
      const literal = version!.datcollversion === null ? "NULL" : "'" + version!.datcollversion.replaceAll("'", "''") + "'";
      await admin(["-c", `UPDATE pg_database SET datcollversion = ${literal} WHERE datname = 'wiki_catalog_recovery_test'`]);
    }
    await expect(restorePageBackup(set, { databaseUrl: url("wiki_catalog_backup_test"), repository }, RESTORE_CONFIRMATION)).rejects.toThrow(PageBackupLocaleError);
    await expect(stat(repository)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await targetState(matching)).toEqual(beforeMatching); expect(await targetState(differing)).toEqual(beforeDiffering);
    expect(await rows(differing, "page")).toEqual(before); expect(await rows(differing, "observation")).toEqual([]);
    expect(await differing`SELECT nspname FROM pg_namespace WHERE nspname LIKE 'lor_%'`).toEqual([]);
    // The operator emits only a fixed, useful diagnostic; never paths, SQL or text.
    const failure = await exec(process.execPath, [path.resolve("scripts/page-backup.mjs"), "restore", "--source", set,
      "--database-url", url("wiki_catalog_backup_test"), "--repository", repository, "--confirmation", RESTORE_CONFIRMATION]).catch(e => e);
    expect(failure.code).toBe(1); expect(failure.stdout).toBe("");
    expect(failure.stderr).toBe("page backup refused: dump encoding or locale is unsupported or differs from the target; inspect the trusted dump and provision a compatible empty database; see docs/page-backup.md\n");
    const options = { databaseUrl: url("wiki_catalog_recovery_test"), repository: path.join(recovery, "recovered-vault") };
    await restorePageBackup(set, options, RESTORE_CONFIRMATION);
    expect(await validatePageBackup(set, options)).toMatchObject({ valid: true });
    expect(await rows(matching, "page")).toEqual(expected.page); expect(await rows(matching, "observation")).toEqual(expected.observation);
    if (matched) {
      const metadata = JSON.parse(await readFile(path.join(set, "COMPLETE.json"), "utf8"));
      expect(metadata.inventory["public.page"]).toBe(fingerprint(expected.page));
      expect(metadata.inventory["public.observation"]).toBe(fingerprint(expected.observation));
    }
  } finally {
    await topic?.close(); await f?.close();
    if (!storageDropped) {
      await sourceStorage();
      await admin(["-c", `DROP TABLESPACE ${identifier(tablespace)}`]);
      await rm(storage, { recursive: true });
    }
    await rm(recovery, { recursive: true, force: true });
  }
});
