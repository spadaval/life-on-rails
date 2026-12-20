// Explicit offline operator controls. No app configuration or default database connection.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, open } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { userInfo } from "node:os";
import path from "node:path";
import postgres from "postgres";
import { captureDatedVault, createDatedFiles, type VaultOptions } from "./dated-files.js";
import { archiveGit as git, checkConnection, localDatabase, readSnapshot } from "./page-archive.js";
import { fingerprint } from "./dated-contract.js";
import { Refused } from "../src/server/errors.js";
import { datedGuardsEnabled } from "./page-writer-core.js";
const exec = promisify(execFile);
export interface BackupOptions extends VaultOptions { databaseUrl: string }
function check(ok: unknown, message: string): asserts ok { if (!ok) throw new Refused("file-backup-refused", message); }
async function connection<T>(options: { databaseUrl: string }, fn: (db: postgres.Sql) => Promise<T>) {
  const target = localDatabase(options.databaseUrl), db = postgres({ ...target, username: userInfo().username, password: () => "", ssl: false,
    max: 1, prepare: false, fetch_types: false, connect_timeout: 5, onnotice: () => {} });
  try { await db.begin(tx => checkConnection(tx, target)); return await fn(db); } finally { await db.end(); }
}
/** Serialize with enrollment, publication and reversal. SHARE permits pg_dump's reads. */
export async function withBackupLock<T>(databaseUrl: string, capture: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  return connection({ databaseUrl }, db => db.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(190027, 1)`;
    await tx`SELECT pg_advisory_xact_lock(190027, 2)`;
    await tx`LOCK TABLE public.page, public.page_version IN SHARE MODE`;
    return capture(tx);
  })) as Promise<T>;
}
/** Match the socket, role and database of the transaction owning the snapshot.
 * Do not let ambient libpq settings select a different cluster or alter the dump. */
export async function dumpSnapshot(tx: postgres.TransactionSql, databaseUrl: string, file: string, snapshotId?: string) {
  const { host, port, database } = localDatabase(databaseUrl);
  const id = snapshotId ?? (await tx`SELECT pg_export_snapshot() AS id`)[0]!.id;
  await exec("pg_dump", ["--host", host, "--port", String(port), "--username", userInfo().username, "--no-password",
    "--dbname", database, "--snapshot", id, "--format=custom", "--no-owner", "--no-acl", "--file", file],
  { env: { PATH: process.env.PATH, LANG: "C.UTF-8" } });
  const dump = await open(file, "r+");
  try { await dump.chmod(0o600); await dump.sync(); } finally { await dump.close(); }
}

/** Approval only: completion still runs through DatedWriter.open and the ordinary publisher lock. */
export async function resolveDatedFiles(options: BackupOptions, observed: string, confirmation: string) {
  return connection(options, db => db.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(190027, 2)`;
    const [c] = await tx`SELECT * FROM lor_dated_writer.control`;
    check(c?.active && c.repository === options.repository && c.prefix === options.prefix, "active matching installation required");
    await createDatedFiles(options).resolve(observed, confirmation);
  }));
}
/** Partial captures are deliberately retained, with no COMPLETE.json. */
export async function backupDatedVault(options: BackupOptions, destination: string, boundary?: () => Promise<void>) {
  return withBackupLock(options.databaseUrl, tx => captureDatedBackup(tx, options, destination, boundary));
}
/** Caller holds withBackupLock, including while choosing SQL-only versus dated protection. */
export async function captureDatedBackup(db: postgres.TransactionSql, options: BackupOptions, destination: string, boundary?: () => Promise<void>, snapshotId?: string) {
  check(path.isAbsolute(destination) && path.normalize(destination) === destination &&
    !destination.startsWith(options.repository + "/") && destination !== options.repository, "new absolute backup outside vault required");
  await mkdir(destination, { mode: 0o700 });
  const root = await open(destination, "r");
  const base = `/proc/${process.pid}/fd/${root.fd}`;
  async function write(name: string, bytes: Buffer | string) {
    const h = await open(`${base}/${name}`, "wx", 0o600);
    try { await h.writeFile(bytes); await h.sync(); } finally { await h.close(); }
  }
  try {
    await db`LOCK TABLE lor_dated_writer.control, lor_dated_writer.member IN SHARE MODE`;
    const state = async () => ({ control: await db`SELECT * FROM lor_dated_writer.control`,
      pages: await readSnapshot(db), members: await db`SELECT * FROM lor_dated_writer.member ORDER BY slug` });
    const beforeSql = await state(), before = await captureDatedVault(options);
    const signature = (c: typeof before) => fingerprint({ revision: c.revision,
      files: [...c.files].map(([file, bytes]) => [file, bytes.toString("base64")]) });
    check(beforeSql.control.length === 1 && beforeSql.control[0]?.format === 1 &&
      beforeSql.control[0]?.repository === options.repository && beforeSql.control[0]?.prefix === options.prefix &&
      beforeSql.control[0]?.baseline && beforeSql.control[0]?.projected, "backup installation differs");
    check(!beforeSql.control[0]?.active || await datedGuardsEnabled(db), "active backup guards differ");
    // SQL first. pg_dump is internally consistent; the before/after checks reject a moving capture.
    await dumpSnapshot(db, options.databaseUrl, `${base}/database.dump`, snapshotId);
    const marker = JSON.parse(before.files.get(".git/lor-dated-writer.json")!.toString("utf8"));
    check(marker.format === 1 && marker.id === beforeSql.control[0]?.marker && marker.prefix === options.prefix && marker.baseline === beforeSql.control[0]?.baseline,
      "backup marker differs from SQL installation");
    check(Array.isArray(marker.heads) && marker.heads.length >= 1 && marker.heads.length <= 2 && marker.heads.includes(before.revision), "backup ref differs from publication journal");
    check(Array.isArray(marker.heads) && marker.heads.every((head: unknown) => typeof head === "string" && /^[a-f0-9]{40}$/.test(head)), "invalid publication journal");
    check(/^[a-f0-9]{40}$/.test(beforeSql.control[0]!.projected), "invalid projected revision");
    await git(path.join(options.repository, ".git"), ["merge-base", "--is-ancestor", marker.baseline, beforeSql.control[0]!.projected]);
    await git(path.join(options.repository, ".git"), ["merge-base", "--is-ancestor", beforeSql.control[0]!.projected, before.revision]);
    // A prepared candidate can precede the ref CAS. Bundle it too, without making another ref.
    await git(path.join(options.repository, ".git"), ["bundle", "create", `${base}/dated.bundle`, "refs/lor/dated-pages", ...marker.heads]);
    const bundle = await open(`${base}/dated.bundle`, "r+");
    try { await bundle.chmod(0o600); await bundle.sync(); } finally { await bundle.close(); }
    // Encode relative names in a single private container. Restore never executes vault text.
    await write("files.json", JSON.stringify([...before.files].map(([file, bytes]) => [file, bytes.toString("base64")])));
    await boundary?.();
    const after = await captureDatedVault(options), afterSql = await state();
    check(signature(before) === signature(after) && fingerprint(beforeSql) === fingerprint(afterSql), "backup changed during capture; retain partial copy and drain writers again");
    const artifacts: Record<string, string> = {};
    for (const name of ["database.dump", "dated.bundle", "files.json"]) {
      const hash = createHash("sha256");
      for await (const chunk of createReadStream(`${base}/${name}`)) hash.update(chunk);
      artifacts[name] = hash.digest("hex");
    }
    await write("COMPLETE.json", JSON.stringify({ format: 1, prefix: options.prefix, revision: before.revision,
      artifacts, baseline: beforeSql.control[0]?.baseline, projected: beforeSql.control[0]?.projected, capture: signature(before) }));
    await root.sync(); return { revision: before.revision, complete: true };
  } finally { await root.close(); }
}
