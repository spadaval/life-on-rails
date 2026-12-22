import { refuseSubjectInstallation } from "./subject-boundary.js";
import { randomUUID } from "node:crypto";
import { chmod, mkdir, open, readdir, rename, stat, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { captureDatedBackup, dumpSnapshot, withBackupLock } from "./dated-backup.js";
import { discoverTopicEvidence } from "./topic-admission.js";
import { capturePageBackup } from "./page-backup.js";

type Config = { DATABASE_URL?: string; LOR_DATED_MODE?: string; LOR_DATED_REPOSITORY?: string; LOR_DATED_PREFIX?: string;
  LOR_TOPIC_MODE?: string; LOR_TOPIC_REPOSITORY?: string; LOR_TOPIC_PREFIX?: string };
function need(ok: unknown): asserts ok { if (!ok) throw new Error("backup installation settings differ"); }
async function syncDirectory(directory: string) {
  const dir = await open(directory, "r");
  try { await dir.sync(); } finally { await dir.close(); }
}

export async function backupPostgres(config: Config) {
  const databaseUrl = config.DATABASE_URL ?? "postgres:///life_on_rails?host=/var/run/postgresql";
  return withBackupLock(databaseUrl, async tx => {
    const [topics] = await tx`SELECT to_regnamespace('lor_topic_writer') AS installed, to_regnamespace('lor_topic_trial') AS trial`;
    need(!topics?.trial);
    await refuseSubjectInstallation(tx);
    // Inspect SQL ownership first. Missing or disabled settings never hide an installation.
    const [schema] = await tx`SELECT to_regnamespace('lor_dated_writer') AS installed`;
    const mode = config.LOR_DATED_MODE || "off";
    need(mode === "git" || mode === "off");
    const out = path.join(homedir(), ".local/share/life-on-rails/backup");
    const name = `lor-${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}-${randomUUID()}`;
    if (topics?.installed) {
      const proof = await discoverTopicEvidence(tx), c = proof.control;
      need(!proof.pending);
      const dates = schema?.installed ? await tx`SELECT * FROM lor_dated_writer.control` : [];
      const d = dates[0];
      need(dates.length === 1 && d?.format === 1 &&
        config.DATABASE_URL && config.LOR_TOPIC_MODE === (c.active ? "git" : "off") &&
        config.LOR_TOPIC_REPOSITORY === c.repository && config.LOR_TOPIC_PREFIX === c.prefix &&
        config.LOR_DATED_REPOSITORY === d.repository && config.LOR_DATED_PREFIX === d.prefix &&
        config.LOR_DATED_MODE === (d.active ? "git" : "off") && d.repository === c.repository);
      await mkdir(out, { recursive: true, mode: 0o700 }); await chmod(out, 0o700);
      await capturePageBackup(tx, { databaseUrl, repository: d.repository, prefix: d.prefix },
        { databaseUrl, repository: c.repository, prefix: c.prefix }, path.join(out, name + ".pages"));
      await syncDirectory(out);
      return "matched set";
    }
    need(!config.LOR_TOPIC_MODE);
    need(!config.LOR_TOPIC_REPOSITORY && !config.LOR_TOPIC_PREFIX);
    if (schema?.installed) {
      const controls = await tx`SELECT * FROM lor_dated_writer.control`;
      const c = controls[0];
      need(controls.length === 1 && c?.format === 1 && config.LOR_DATED_MODE === (c.active ? "git" : "off") &&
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
    await dumpSnapshot(tx, databaseUrl, partial);
    await rename(partial, complete);
    await syncDirectory(out);
    // This run always counts as the latest success, even after a backward clock change.
    // Only the six newest previous SQL dumps participate in rotation.
    const dumps = await Promise.all((await readdir(out, { withFileTypes: true })).filter(f => f.isFile() && f.name !== path.basename(complete) &&
      /^lor-\d{8}T\d{6}(?:-[a-f0-9-]{36})?\.dump$/.test(f.name))
      .map(async f => ({ name: f.name, at: (await stat(path.join(out, f.name), { bigint: true })).mtimeNs })));
    dumps.sort((a, b) => a.at > b.at ? -1 : a.at < b.at ? 1 : b.name.localeCompare(a.name));
    for (const old of dumps.slice(6)) await unlink(path.join(out, old.name));
    if (dumps.length > 6) await syncDirectory(out);
    return "SQL dump";
  });
}
