import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { lstat, realpath, readdir, rename } from "node:fs/promises";
import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { checkConnection, localDatabase } from "../../scripts/page-archive.ts";
import { RESTORE_CONFIRMATION, restorePageBackup, validatePageBackup } from "../../scripts/page-backup.ts";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION } from "../../scripts/installed-topic-writer.ts";
import { createPageInTransaction } from "../../src/server/memory/pages.ts";
import { checkedDatabase, fixture } from "../installed-topic-writer/fixture.ts";

const { env } = process;
export const root = path.dirname(env.PGHOST);
const vaults = new Map();
const source = "wiki_catalog_source_test";
const database = key => {
  assert(["source", "backup", "recovery"].includes(key));
  return "postgres:///wiki_catalog_" + key + "_test?host=" + env.PGHOST;
};
export function settings(key) {
  const repo = vaults.get(key);
  assert(repo);
  return { DATABASE_URL: database(key), LOR_TEST_DATABASE_URL: database(key), LOR_TOPIC_SOURCE_URL: database(key),
    LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: repo, LOR_DATED_PREFIX: "Journal",
    LOR_TOPIC_MODE: "git", LOR_TOPIC_REPOSITORY: repo, LOR_TOPIC_PREFIX: "Wiki" };
}
const admin = statement => execFileSync("psql", ["-XwqAt", "-v", "ON_ERROR_STOP=1", "-U", "fixture_admin",
  "-d", "postgres", "-c", statement], { encoding: "utf8" }).trim();

async function use(key, fn) {
  const target = localDatabase(database(key));
  const db = postgres({ ...target, max: 1, onnotice() {} });
  try {
    await db.begin(tx => checkConnection(tx, target));
    return await fn(db);
  } finally { await db.end(); }
}

export async function provision() {
  assert.match(root, /^\/tmp\/lor-note-recovery\.[a-zA-Z0-9]{8}$/);
  assert.equal(await realpath(root), root);
  assert.equal(env.TMPDIR, root + "/tmp");
  assert.equal(env.HOME, root + "/home");
  assert.equal(env.PGHOST, root + "/socket");
  assert.equal(env.DATABASE_URL, database("source"));
  assert.equal(admin("SELECT current_setting('data_directory') WHERE current_setting('listen_addresses')='' AND inet_server_addr() IS NULL"), root + "/data");
  // Drizzle sets its own timestamp serializers on the supplied pool.
  // Keep the application's postgres.js codecs on the writer connections.
  await use("source", db => migrate(drizzle(db), { migrationsFolder: path.resolve("drizzle") }));
  const db = await checkedDatabase(env.DATABASE_URL);
  try {
    const [role] = await db`select rolsuper, rolcreatedb, rolcreaterole from pg_roles where rolname=current_user`;
    assert(role && !role.rolsuper && !role.rolcreatedb && !role.rolcreaterole);
    const f = await fixture(db, env.DATABASE_URL);
    vaults.set("source", f.options.repository);
    await f.dated.close();
    const plan = await Topic.inspect(f.options);
    const topics = await Topic.activate(f.options, plan.members, plan.pin, TOPIC_CONFIRMATION);
    await topics.close();
    await db.begin(tx => createPageInTransaction(tx, { slug: "inbox", title: "Inbox", body: "Opening\n", via: "ui" }));
    await db`insert into intent (id, type, title) values ('00000000-0000-4000-8000-000000000017','task','Test the radio')`;
  } finally { await db.end(); }
}

// A deferred failure sees the actual append and receipt in the same transaction.
// The nontransactional sequence proves the failing code ran before commit.
export async function interruptCommit(enable) {
  await use("source", async db => {
    if (enable) {
      await db.unsafe(`
        CREATE SEQUENCE failed_note_commits;
        CREATE FUNCTION interrupt_commit() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF EXISTS (SELECT 1 FROM page WHERE id=NEW.inbox_id AND head_version=NEW.accepted_version) THEN
            PERFORM nextval('failed_note_commits');
          END IF;
          RAISE EXCEPTION 'fictional interruption at commit';
        END $$;
        CREATE CONSTRAINT TRIGGER stop_note AFTER INSERT ON note_receipt DEFERRABLE INITIALLY DEFERRED
          FOR EACH ROW EXECUTE FUNCTION interrupt_commit();`);
    } else {
      const [seen] = await db`select is_called, last_value::int from failed_note_commits`;
      assert(seen.is_called && seen.last_value === 1);
      await db.unsafe("DROP TRIGGER stop_note ON note_receipt; DROP FUNCTION interrupt_commit(); DROP SEQUENCE failed_note_commits");
    }
  });
}

export async function inspect(key) {
  return use(key, db => db.begin("isolation level repeatable read read only", async tx => {
    await tx`SET LOCAL timezone='UTC'`;
    await tx`SET LOCAL row_security=off`;
    const tables = await tx`SELECT schemaname, tablename FROM pg_tables
      WHERE schemaname NOT IN ('pg_catalog','information_schema') ORDER BY 1,2`;
    const rows = {};
    for (const t of tables) {
      const name = t.schemaname + "." + t.tablename;
      // Only these installation locators are rebound on an offline restore.
      const row = name === "lor_topic_writer.control" ? tx`to_jsonb(r)-'repository'-'database_identity'` :
        name === "lor_dated_writer.control" ? tx`to_jsonb(r)-'repository'` : tx`to_jsonb(r)`;
      rows[name] = Array.from(await tx`select (${row})::text as body from ${tx(name)} r order by 1`, r => r.body);
    }
    assert.equal(rows["public.intent"].length, 1);
    const [inbox] = await tx`select id, head_version, body from page where slug='inbox'`;
    const versions = Array.from(await tx`select version, body, via, source_ref from page_version
      where page_id=${inbox.id} order by version`);
    const receipts = Array.from(await tx`select * from note_receipt order by accepted_version`,
      r => ({ ...r, accepted_at: r.accepted_at.toISOString() }));
    return { rows, inbox, versions, receipts };
  }));
}

export async function backup() {
  const dir = env.HOME + "/.local/share/life-on-rails/backup";
  const before = await readdir(dir).catch(e => { if (e.code !== "ENOENT") throw e; return []; });
  const snapshot = await inspect("source");
  const output = execFileSync("bash", [path.resolve("scripts/backup-postgres.sh")],
    { cwd: root, env: { ...env, ...settings("source") }, encoding: "utf8", timeout: 120000 });
  assert.equal(output, "backup ok: matched set\n");
  const added = (await readdir(dir)).filter(x => x.endsWith(".pages") && !before.includes(x));
  assert.equal(added.length, 1);
  return { snapshot, set: path.join(dir, added[0]) };
}

export async function takeOffline() {
  const repo = vaults.get("source");
  await rename(repo, root + "/unavailable");
  await assert.rejects(lstat(repo), e => e.code === "ENOENT");
  admin("ALTER DATABASE " + source + " ALLOW_CONNECTIONS false");
  await confirmOffline();
}
export async function confirmOffline() {
  const test = "SELECT NOT datallowconn AND NOT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname='" + source
    + "') FROM pg_database WHERE datname='" + source + "'";
  assert.equal(admin(test), "t");
  await assert.rejects(lstat(vaults.get("source")), e => e.code === "ENOENT");
}
export async function restore(key, { set, snapshot }) {
  await confirmOffline();
  const options = { databaseUrl: database(key), repository: root + "/" + key };
  await restorePageBackup(set, options, RESTORE_CONFIRMATION);
  await validatePageBackup(set, options);
  assert.deepEqual(await inspect(key), snapshot);
  await confirmOffline();
  vaults.set(key, options.repository);
}
