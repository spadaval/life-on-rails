import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chmod, mkdir, open, readdir, rename, stat, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { captureDatedBackup, withBackupLock } from "./dated-backup.js";

const exec = promisify(execFile);
type Config = { DATABASE_URL?: string; LOR_DATED_MODE?: string; LOR_DATED_REPOSITORY?: string; LOR_DATED_PREFIX?: string };
const need = (ok: unknown) => { if (!ok) throw new Error("backup installation settings differ"); };
async function syncDirectory(directory: string) {
  const dir = await open(directory, "r");
  try { await dir.sync(); } finally { await dir.close(); }
}

export async function backupPostgres(config: Config) {
  const databaseUrl = config.DATABASE_URL ?? "postgres:///life_on_rails?host=/var/run/postgresql";
  return withBackupLock(databaseUrl, async tx => {
    // Inspect SQL ownership first. Missing or disabled settings never hide an installation.
    const [schema] = await tx`SELECT to_regnamespace('lor_dated_writer') AS installed`;
    const mode = config.LOR_DATED_MODE ?? "off";
    need(mode === "git" || mode === "off");
    const out = path.join(homedir(), ".local/share/life-on-rails/backup");
    const name = `lor-${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}-${randomUUID()}`;
    if (schema?.installed) {
      const controls = await tx`SELECT * FROM lor_dated_writer.control`;
      const c = controls[0];
      need(controls.length === 1 && c?.format === 1 && (!c.active || mode === "git") &&
        config.DATABASE_URL && config.LOR_DATED_REPOSITORY && config.LOR_DATED_PREFIX &&
        c.repository === config.LOR_DATED_REPOSITORY && c.prefix === config.LOR_DATED_PREFIX);
      await mkdir(out, { recursive: true, mode: 0o700 }); await chmod(out, 0o700);
      await captureDatedBackup(tx, { databaseUrl, repository: config.LOR_DATED_REPOSITORY!, prefix: config.LOR_DATED_PREFIX! }, path.join(out, name + ".dated"));
      await syncDirectory(out);
      // Dated sets and prior SQL dumps are retained. No implicit deletion after activation or reversal.
      return "dated set";
    }
    need(mode === "off" && !config.LOR_DATED_REPOSITORY && !config.LOR_DATED_PREFIX);
    await mkdir(out, { recursive: true, mode: 0o700 }); await chmod(out, 0o700);
    const partial = path.join(out, name + ".dump.partial"), complete = path.join(out, name + ".dump");
    const [snapshot] = await tx`SELECT pg_export_snapshot() AS id`;
    await exec("pg_dump", ["--dbname", databaseUrl, "--snapshot", snapshot!.id, "--format=custom", "--no-owner", "--no-acl", "--file", partial]);
    const dump = await open(partial, "r+");
    try { await dump.chmod(0o600); await dump.sync(); } finally { await dump.close(); }
    await rename(partial, complete);
    await syncDirectory(out);
    // Only successful SQL dumps in this command's naming scheme participate in the original seven-dump policy.
    const dumps = await Promise.all((await readdir(out, { withFileTypes: true })).filter(f => f.isFile() &&
      /^lor-\d{8}T\d{6}(?:-[a-f0-9-]{36})?\.dump$/.test(f.name))
      .map(async f => ({ name: f.name, at: (await stat(path.join(out, f.name), { bigint: true })).mtimeNs })));
    dumps.sort((a, b) => a.at > b.at ? -1 : a.at < b.at ? 1 : a.name.localeCompare(b.name));
    for (const old of dumps.slice(7)) await unlink(path.join(out, old.name));
    return "SQL dump";
  });
}
