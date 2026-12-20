// No migrations or fixture writes: exercise the real shared identity proof as the login owner.
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir, userInfo } from "node:os";
import path from "node:path";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { checkConnection, localDatabase } from "../../scripts/page-archive.js";

const opts = localDatabase(process.env.LOR_ARCHIVE_SOURCE_URL ?? "");
const target = localDatabase(process.env.LOR_ARCHIVE_TARGET_URL ?? "");
let db: postgres.Sql, temp: string | undefined;
const role = (sql: postgres.Sql | postgres.TransactionSql) => sql`SELECT rolsuper, rolcreaterole, rolcreatedb, rolreplication,
  pg_has_role(current_user, 'pg_monitor', 'MEMBER') AS monitor,
  pg_has_role(current_user, 'pg_read_all_settings', 'MEMBER') AS settings
  FROM pg_catalog.pg_roles WHERE rolname = current_user`;
const locks = (sql: postgres.Sql | postgres.TransactionSql) => sql`SELECT classid, objid, objsubid, mode, granted
  FROM pg_catalog.pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid() ORDER BY classid, objid, objsubid`;

beforeAll(() => {
  expect(opts.database).toMatch(/_test$/); expect(target.database).toMatch(/_test$/);
  expect(opts.database).not.toBe(target.database); expect(opts.host).toBe(target.host); expect(opts.port).toBe(target.port);
  db = postgres({ ...opts, username: userInfo().username, password: () => "", ssl: false,
    max: 1, prepare: false, fetch_types: false, onnotice: () => {},
    connection: { default_transaction_read_only: true } });
});
afterEach(async () => { vi.unstubAllEnvs(); if (temp) await rm(temp, { recursive: true, force: true }); temp = undefined; });
afterAll(async () => { await db?.end(); });

it("verifies the owner in repeatable-read read-only mode without changing rights or leaving locks after commit", async () => {
  const beforeRole = await role(db), beforeLocks = await locks(db);
  await db.begin("isolation level repeatable read read only", async tx => {
    const [setting] = await tx`SELECT (SELECT setting FROM pg_catalog.pg_settings WHERE name = 'unix_socket_directories') AS setting`;
    if (setting!.setting === null) {
      expect(beforeRole[0]).toEqual({ rolsuper: false, rolcreaterole: false, rolcreatedb: false, rolreplication: false, monitor: false, settings: false });
      await expect(tx.savepoint(sp => sp`SELECT current_setting('unix_socket_directories')`)).rejects.toMatchObject({ code: "42501" });
    }
    await checkConnection(tx, opts);
    expect((await tx`SHOW transaction_isolation`)[0]!.transaction_isolation).toBe("repeatable read");
    expect((await tx`SHOW transaction_read_only`)[0]!.transaction_read_only).toBe("on");
    expect((await tx`SHOW default_transaction_read_only`)[0]!.default_transaction_read_only).toBe("on");
    if (setting!.setting === null) expect(await locks(tx)).toEqual([expect.objectContaining({ objsubid: 2, mode: "ShareLock", granted: true })]);
  });
  expect(await locks(db)).toEqual(beforeLocks); expect(await role(db)).toEqual(beforeRole);
});

it("releases the proof on rollback and supports repeated checks in one transaction", async () => {
  const before = await locks(db), marker = new Error("synthetic rollback");
  await expect(db.begin("read only", async tx => {
    await checkConnection(tx, opts); await checkConnection(tx, opts); throw marker;
  })).rejects.toBe(marker);
  expect(await locks(db)).toEqual(before);
});

it("requires a newly acquired signal even when the supplied metadata and PID match a live backend", async () => {
  await db.begin("read only", async tx => {
    const pretended = (async (sql: TemplateStringsArray, ...values: unknown[]) => {
      if (sql.join("").includes("pg_try_advisory_xact_lock_shared")) return [{ held: true }];
      // Exercise the hidden-setting branch even when a test operator can see it.
      const rows = await tx(sql, ...values as never[]);
      return rows.map(row => ({ ...row, sockets: null }));
    }) as unknown as postgres.TransactionSql;
    await expect(checkConnection(pretended, opts)).rejects.toThrow("socket identity mismatch");
    expect(await locks(tx)).toEqual([]);
  });
});

it("rejects a real connection to the wrong requested database", async () => {
  await expect(db.begin("read only", tx => checkConnection(tx, target))).rejects.toThrow("connection identity mismatch");
});

it("accepts directory symlinks despite hostile ambient libpq variables", async () => {
  temp = await mkdtemp(path.join(tmpdir(), "lor-socket-proof-"));
  const alias = path.join(temp, "directory-alias"); await symlink(opts.host, alias);
  vi.stubEnv("PGHOST", "/unrelated"); vi.stubEnv("PGPORT", "1");
  vi.stubEnv("PGDATABASE", "unrelated"); vi.stubEnv("PGUSER", "unrelated");
  vi.stubEnv("PGOPTIONS", "-c default_transaction_read_only=off");
  await db.begin("read only", tx => checkConnection(tx, { ...opts, host: alias }));
});

it("refuses a socket-file symlink or regular file without trusting a successful redirected connection", async () => {
  temp = await mkdtemp(path.join(tmpdir(), "lor-socket-proof-"));
  const alias = path.join(temp, "file-alias"); await mkdir(alias);
  const file = path.join(alias, `.s.PGSQL.${opts.port}`);
  await symlink(path.join(opts.host, `.s.PGSQL.${opts.port}`), file);
  const redirected = postgres({ ...opts, host: alias, username: userInfo().username, ssl: false, max: 1, fetch_types: false });
  try {
    expect((await redirected`SELECT current_database() AS name`)[0]!.name).toBe(opts.database);
    await expect(redirected.begin("read only", tx => checkConnection(tx, { ...opts, host: alias }))).rejects.toThrow("socket identity mismatch");
  } finally { await redirected.end(); }
  await rm(file); await writeFile(file, "synthetic regular file");
  await expect(db.begin("read only", tx => checkConnection(tx, { ...opts, host: alias }))).rejects.toThrow("socket identity mismatch");
});
