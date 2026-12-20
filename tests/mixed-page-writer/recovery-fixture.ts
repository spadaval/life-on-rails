// Matched synthetic capture only. This does not change the installation's backup command.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { userInfo } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type postgres from "postgres";
import { captureDatedBackup } from "../../scripts/dated-backup.js";
import { archiveGit as git, checkConnection, localDatabase } from "../../scripts/page-archive.js";
import { createDatedFiles } from "../../scripts/dated-files.js";
import type { MixedPageTrialOptions } from "../../scripts/mixed-page-trial.js";
const exec = promisify(execFile);
const digest = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
const artifacts = ["database.dump", "dated.bundle", "files.json", "COMPLETE.json", "topic.bundle", "topic-marker"];
export async function captureMatched(db: postgres.Sql, options: MixedPageTrialOptions, destination: string) {
  const source = localDatabase(options.topic.databaseUrl);
  if (process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1" || process.env.LOR_TEST_SKIP_BOOT !== "1" ||
    !source.database.endsWith("_test") || source.host !== process.env.PGHOST || options.topic.databaseUrl !== process.env.DATABASE_URL ||
    options.dated.databaseUrl !== options.topic.databaseUrl || process.env.LOR_TEST_DATABASE_URL !== process.env.DATABASE_URL) throw Error("explicit synthetic matched capture required");
  return db.begin(async tx => {
    await checkConnection(tx, source);
    await tx`SELECT pg_advisory_xact_lock(190027, 1)`;
    await tx`SELECT pg_advisory_xact_lock(190027, 2)`;
    await tx`LOCK TABLE public.page, public.page_version IN SHARE MODE`;
    await tx`LOCK TABLE lor_topic_trial.control, lor_topic_trial.member IN SHARE MODE`;
    const [topic] = await tx`SELECT * FROM lor_topic_trial.control`;
    await captureDatedBackup(tx, options.dated, destination);
    await git(path.join(options.topic.repository, ".git"), ["bundle", "create", path.join(destination, "topic.bundle"), "refs/lor/topic-pages"]);
    await writeFile(path.join(destination, "topic-marker"), await readFile(path.join(options.topic.repository, ".git/lor-topic-rehearsal")), { mode: 0o600 });
    const hashes: Record<string, string> = {};
    for (const name of artifacts) hashes[name] = digest(await readFile(path.join(destination, name)));
    const manifest = JSON.stringify({ format: "fictional-matched-1", artifacts: hashes, topic: topic!.projected });
    await writeFile(path.join(destination, "MATCHED.json"), manifest, { mode: 0o600 });
    return digest(manifest); // Keep this pin separately from the captured artifacts.
  });
}
export async function verifyMatched(destination: string, approvedPin: string) {
  const bytes = await readFile(path.join(destination, "MATCHED.json"));
  if (digest(bytes) !== approvedPin) throw Error("matched manifest differs from the separately retained pin");
  const manifest = JSON.parse(bytes.toString());
  if (manifest.format !== "fictional-matched-1" || Object.keys(manifest.artifacts).sort().join() !== [...artifacts].sort().join()) throw Error("incomplete matched capture");
  for (const name of artifacts) if (digest(await readFile(path.join(destination, name))) !== manifest.artifacts[name]) throw Error("matched artifact differs: " + name);
  return manifest as { topic: string };
}
export async function restoreMatched(destination: string, approvedPin: string, databaseUrl: string, root: string): Promise<MixedPageTrialOptions> {
  const target = localDatabase(databaseUrl);
  if (!target.database.endsWith("_test") || target.host !== process.env.PGHOST || process.env.LOR_ENV_FILE !== "/dev/null" ||
    process.env.LOR_NO_JOBS !== "1" || process.env.LOR_TEST_SKIP_BOOT !== "1" || databaseUrl !== process.env.LOR_DATED_BACKUP_URL ||
    databaseUrl === process.env.DATABASE_URL || !path.isAbsolute(root) || !root.startsWith("/tmp/lor-mixed-trial-")) throw Error("explicit distinct synthetic restore required");
  const manifest = await verifyMatched(destination, approvedPin);
  // Completeness is proved before either SQL or filesystem restoration starts.
  await exec("pg_restore", ["--host", target.host, "--port", String(target.port), "--username", userInfo().username, "--no-password", "--dbname", target.database,
    "--clean", "--if-exists", "--no-owner", "--no-acl", "--exit-on-error", path.join(destination, "database.dump")], { env: { PATH: process.env.PATH, LANG: "C.UTF-8" } });
  const topic = path.join(root, "topic"), dated = path.join(root, "journal");
  for (const [repository, bundle, ref, revision] of [
    [topic, "topic.bundle", "refs/lor/topic-pages", manifest.topic],
    [dated, "dated.bundle", "refs/lor/dated-pages", JSON.parse(await readFile(path.join(destination, "COMPLETE.json"), "utf8")).revision],
  ]) {
    await mkdir(repository!, { recursive: true, mode: 0o700 });
    await git(null, ["init", "--template=", "--initial-branch=restored", repository!]);
    await git(path.join(repository!, ".git"), ["bundle", "verify", path.join(destination, bundle!)]);
    await git(path.join(repository!, ".git"), ["bundle", "unbundle", path.join(destination, bundle!)]);
    await git(path.join(repository!, ".git"), ["update-ref", ref!, revision!]);
  }
  await writeFile(path.join(topic, ".git/lor-topic-rehearsal"), await readFile(path.join(destination, "topic-marker")), { mode: 0o600 });
  for (const [name, encoded] of JSON.parse(await readFile(path.join(destination, "files.json"), "utf8")) as [string, string][]) {
    if (path.isAbsolute(name) || name.split("/").some(p => p === ".." || p === "" || p === ".")) throw Error("invalid captured path");
    const file = path.join(dated, name); await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    await writeFile(file, Buffer.from(encoded, "base64"), { mode: 0o600 });
  }
  return { topic: { databaseUrl, repository: topic }, dated: { databaseUrl, repository: dated, prefix: "Journal", files: createDatedFiles({ repository: dated, prefix: "Journal" }) } };
}
