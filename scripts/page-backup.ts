// Offline matched backup and relocation. Vault text and saved paths are data, never commands.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, mkdir, mkdtemp, rm, realpath } from "node:fs/promises";
import { tmpdir, userInfo } from "node:os";
import path from "node:path";
import { promisify, isDeepStrictEqual } from "node:util";
import postgres from "postgres";
import { z } from "zod";
import { captureDatedBackup, type BackupOptions, withBackupLock } from "./dated-backup.js";
import { captureDatedVault, parseDatedFileState } from "./dated-files.js";
import { archiveGit as git, localDatabase, checkConnection } from "./page-archive.js";
import { fingerprint } from "./dated-contract.js";
import { topicGuardsEnabled, datedGuardsEnabled } from "./page-writer-core.js";
import { verifyTopicProtection } from "./topic-contract.js";
import { checkBackupPath, verifyHistory, verifySqlGroup, requireBackup as check, type GroupControl, type GroupCapture } from "./page-backup-history.js";
import { discoverTopicEvidence, validateTopicEvidence, TopicAdmissionEvidence, SubjectEvidence } from "./topic-admission.js";
import { captureTopicVault } from "./installed-topic-writer.js";
import { checkRestoreLocale } from "./page-backup-locale.js";
const exec = promisify(execFile);
export const RESTORE_CONFIRMATION = "restore page backup into this empty database and new vault";
export interface RestoreOptions { databaseUrl: string; repository: string }
const signature = (c: GroupCapture) => fingerprint({ revision: c.revision, files: [...c.files].map(([n, b]) => [n, b.toString("base64")]) });
const ref = (topic: boolean) => `refs/lor/${topic ? "topic" : "dated"}-pages`;
const markerName = (topic: boolean) => `.git/lor-${topic ? "topic" : "dated"}-writer.json`;
const stateName = (topic: boolean) => `.git/lor-${topic ? "topic" : "dated"}-files/state.json`;
async function privateRead(file: string) {
  const h = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try { const a = await h.stat({ bigint: true }); check(a.isFile() && a.nlink === 1n && (a.mode & 0o077n) === 0n, "private ordinary artifact required");
    const bytes = await h.readFile(), b = await h.stat({ bigint: true });
    check(a.ino === b.ino && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs, "artifact changed"); return bytes;
  } finally { await h.close(); }
}
async function artifactDigest(file: string) {
  const h = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const a = await h.stat({ bigint: true }); check(a.isFile() && a.nlink === 1n && (a.mode & 0o077n) === 0n, "private ordinary artifact required");
    const hash = createHash("sha256");
    for await (const chunk of h.createReadStream({ autoClose: false })) hash.update(chunk);
    const b = await h.stat({ bigint: true });
    check(a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs, "artifact changed");
    return hash.digest("hex");
  } finally { await h.close(); }
}

async function privateWrite(file: string, bytes: Buffer | string) {
  const h = await open(file, "wx", 0o600);
  try { await h.writeFile(bytes); await h.sync(); } finally { await h.close(); }
}
async function syncDir(dir: string) { const h = await open(dir, "r"); try { await h.sync(); } finally { await h.close(); } }
async function sqlInventory(tx: postgres.TransactionSql) {
  await tx`SET LOCAL timezone = 'UTC'`;
  await tx`SET LOCAL row_security = off`;
  const tables = await tx`SELECT schemaname, tablename FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY schemaname, tablename`;
  const inventory: Record<string, string> = {};
  for (const t of tables) {
    // Preserve format-1 hashes while bounding client memory to one cursor batch.
    const hash = createHash("sha256").update("["); let first = true;
    for await (const rows of tx`SELECT to_jsonb(r)::text AS row FROM ${tx(t.schemaname + "." + t.tablename)} r ORDER BY to_jsonb(r)::text COLLATE "C"`.cursor(128)) {
      for (const row of rows) { if (!first) hash.update(","); first = false; hash.update(JSON.stringify(row.row)); }
    }
    inventory[t.schemaname + "." + t.tablename] = hash.update("]").digest("hex");
  }
  return inventory;
}
async function control(tx: postgres.TransactionSql, topic: boolean) {
  const schema = topic ? "lor_topic_writer" : "lor_dated_writer";
  await tx`LOCK TABLE ${tx.unsafe(schema + ".control")}, ${tx.unsafe(schema + ".member")} IN SHARE MODE`;
  const rows = await tx`SELECT * FROM ${tx.unsafe(schema + ".control")}`;
  check(rows.length === 1 && (topic ? [2, 3, 4].includes(rows[0]?.format) : rows[0]?.format === 1), "invalid writer control");
  if (topic && rows[0]!.format >= 3) await tx`LOCK TABLE lor_topic_writer.admission IN SHARE MODE`;
  const proof = topic ? await discoverTopicEvidence(tx) : undefined;
  check(!proof?.pending, "pending admission cannot be captured");
  (proof?.format === 4 ? subjectControlSchema : controlSchema).parse(rows[0]);
  return { row: rows[0] as GroupControl, admission: proof?.evidence };
}
async function verified(tx: postgres.TransactionSql, options: BackupOptions, topic: boolean) {
  const { row: c, admission } = await control(tx, topic);
  check(c.repository === options.repository && c.prefix === options.prefix, "writer settings differ");
  check(!c.active || await (topic ? topicGuardsEnabled : datedGuardsEnabled)(tx), "active guards differ");
  const capture = topic ? await captureTopicVault({ ...options, expanded: c.format >= 3 }) : await captureDatedVault(options);
  const history = await verifyHistory(options.repository, options.prefix, capture, c, topic, admission);
  if (topic) {
    try { await lstat(path.join(options.repository, ".git/lor-topic-rehearsal")); check(false, "trial repository refused"); }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
    const s = await lstat(path.join(options.repository, ".git"), { bigint: true });
    check(history.marker.database === fingerprint(localDatabase(options.databaseUrl)) && history.marker.gitIdentity === `${s.dev}:${s.ino}`, "topic database or Git identity differs");
  }
  await verifySqlGroup(tx, c, history, topic);
  return { control: c, capture, history, admission };
}
/** Directory names obey the publisher's persisted grammar; identities remain in file state. */
function verifyDirectoryInventory(names: string[], files: Map<string, Buffer>, prefix: string) {
  const state = parseDatedFileState(files.get(stateName(true))!, prefix, true);
  check(new Set(names).size === names.length && isDeepStrictEqual([...names].sort(), names), "invalid captured directory inventory");
  parseDatedFileState(Buffer.from(JSON.stringify({ ...state, directories: Object.fromEntries(names.map(n => [n, "1:2"])) })), prefix, true);
  check(Object.keys(state.directories!).every(n => names.includes(n)) && [...files.keys()].every(n => names.includes(path.posix.dirname(n))), "incomplete captured directory inventory");
}
/** Capture and offline verification must agree before declaring a set complete. */
function checkInventoryTables(inventory: Record<string, string>, format: string) {
  const has = (name: string) => Object.hasOwn(inventory, name);
  check(["public.page", "public.page_version", "lor_dated_writer.control", "lor_dated_writer.member",
    "lor_topic_writer.control", "lor_topic_writer.member"].every(has), "SQL inventory metadata differs");
  check(has("lor_topic_writer.admission") === includesAdmissions(format), "SQL admission schema differs");
  if (format === "lor-page-backup-3") check(["public.entity", "public.intent", "public.note_receipt"].every(has),
    "missing subject or phone receipt table");
}
/** Caller holds both publisher locks, then page SHARE locks. Never reconciles either writer. */
export async function capturePageBackup(tx: postgres.TransactionSql, dated: BackupOptions, topic: BackupOptions, destination: string) {
  check(dated.databaseUrl === topic.databaseUrl && dated.repository === topic.repository && dated.prefix !== topic.prefix &&
    !dated.prefix.startsWith(topic.prefix + "/") && !topic.prefix.startsWith(dated.prefix + "/"), "one database, one vault, disjoint prefixes required");
  check(path.isAbsolute(destination) && path.normalize(destination) === destination && !destination.startsWith(dated.repository + "/") && destination !== dated.repository, "new destination outside vault required");
  const [trace] = await tx`SELECT to_regnamespace('lor_topic_trial') AS trial`; check(!trace?.trial, "trial backup refused");
  await mkdir(destination, { mode: 0o700 });
  const beforeD = await verified(tx, dated, false), beforeT = await verified(tx, topic, true);
  if (beforeT.control.format >= 3) verifyDirectoryInventory(beforeT.capture.directories, beforeT.capture.files, topic.prefix);
  const [snapshot] = await tx`SELECT pg_export_snapshot() AS id`;
  // The inventory and pg_dump import the SAME snapshot. Other SQL tables may keep changing.
  const inventory = await connection(dated.databaseUrl, db => db.begin("isolation level repeatable read", async copy => {
    await copy.unsafe("SET TRANSACTION SNAPSHOT '" + snapshot!.id.replaceAll("'", "''") + "'");
    if (beforeT.control.format === 4) {
      // Recheck current subjects and all retained versions in the same
      // snapshot pg_dump will use. The Git approval describes the original
      // attachment, even when the link has subsequently moved or vanished.
      const proof = await discoverTopicEvidence(copy);
      check(isDeepStrictEqual(proof.control, beforeT.control) &&
        isDeepStrictEqual(proof.evidence, beforeT.admission), "snapshot subject authority differs");
      await verifySqlGroup(copy, beforeT.control, beforeT.history, true);
      await verifySqlGroup(copy, beforeD.control, beforeD.history, false);
    }
    return sqlInventory(copy);
  }));
  const format = beforeT.control.format === 4 ? "lor-page-backup-3"
    : beforeT.control.format === 3 ? "lor-page-backup-2" : "lor-page-backup-1";
  checkInventoryTables(inventory, format);
  await captureDatedBackup(tx, dated, path.join(destination, "dated"), undefined, snapshot!.id);
  const topicBundle = path.join(destination, "topic.bundle");
  await git(topic.repository + "/.git", ["bundle", "create", topicBundle, ref(true), ...beforeT.history.marker.heads]);
  const bundle = await open(topicBundle, "r+"); try { await bundle.chmod(0o600); await bundle.sync(); } finally { await bundle.close(); }
  await privateWrite(path.join(destination, "topic-files.json"), JSON.stringify([...beforeT.capture.files].map(([n, b]) => [n, b.toString("base64")])));
  const afterD = await verified(tx, dated, false), afterT = await verified(tx, topic, true);
  check(signature(beforeD.capture) === signature(afterD.capture) && signature(beforeT.capture) === signature(afterT.capture) &&
    fingerprint(beforeD.control) === fingerprint(afterD.control) && fingerprint(beforeT.control) === fingerprint(afterT.control) &&
    isDeepStrictEqual(beforeT.capture.directories, afterT.capture.directories) && isDeepStrictEqual(beforeT.admission, afterT.admission), "capture changed; retain partial set and quiesce writers");
  const artifacts: Record<string, string> = {};
  for (const n of ["dated/COMPLETE.json", "dated/database.dump", "dated/dated.bundle", "dated/files.json", "topic.bundle", "topic-files.json"])
    artifacts[n] = await artifactDigest(path.join(destination, n));
  await privateWrite(path.join(destination, "COMPLETE.json"), JSON.stringify({
    format, database: localDatabase(dated.databaseUrl),
    ...(includesAdmissions(format) ? { admission: beforeT.admission, topicDirectories: beforeT.capture.directories } : {}),
    repository: dated.repository, dated: beforeD.control, topic: beforeT.control, topicRevision: beforeT.capture.revision, inventory, artifacts }));
  await syncDir(destination);
}

type SetInfo = { matched: boolean; source: string; dated: { prefix: string; revision: string; baseline: string; projected: string; capture: string };
  metadata: any; datedFiles: Map<string, Buffer>; topicFiles?: Map<string, Buffer> };
async function restoredProtection(info: SetInfo, repository: string, files = false) {
  const rules = (await privateRead(path.join(repository, ".git/info/exclude"))).toString().split(/\r?\n/);
  const subtrees = [`${info.dated.prefix}/days/`, `${info.dated.prefix}/weeks/`, ...(info.matched ? [`${info.metadata.topic.prefix}/topics/`,
    ...(includesAdmissions(info.metadata.format) ? [`${info.metadata.topic.prefix}/authored/`] : [])] : [])];
  const args = ["--work-tree=" + repository, "-c", "core.excludesFile=/dev/null", "-c", "core.ignoreCase=false"];
  check((await git(repository + "/.git", [...args, "ls-files", "-z"])).length === 0, "restored index is not empty");
  for (const subtree of subtrees) {
    check(rules.includes("/" + subtree), "restored local exclusion missing");
    check((await git(repository + "/.git", [...args, "ls-files", "-z", "--", subtree])).length === 0, "restored private subtree is staged");
    await git(repository + "/.git", [...args, "check-ignore", "-q", "--", subtree]);
  }
  if (files) for (const name of [...info.datedFiles.keys(), ...(info.topicFiles?.keys() ?? [])].filter(n => !n.startsWith(".git/")))
    await git(repository + "/.git", [...args, "check-ignore", "-q", "--", name]);
}
function decodeFiles(bytes: Buffer, prefix: string, topic: boolean) {
  check(/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(prefix), "invalid prefix");
  const entries: unknown = JSON.parse(bytes.toString()), files = new Map<string, Buffer>(); check(Array.isArray(entries), "invalid file container");
  for (const entry of entries) {
    check(Array.isArray(entry) && entry.length === 2 && entry.every(v => typeof v === "string"), "invalid file entry");
    const [name, encoded] = entry as [string, string];
    checkBackupPath(name, prefix, topic);
    check(!files.has(name), "duplicate captured path");
    const b = Buffer.from(encoded, "base64"); check(b.toString("base64") === encoded, "invalid file encoding"); files.set(name, b);
  }
  check(files.has(markerName(topic)) && files.has(stateName(topic)), "missing marker or file state");
  parseDatedFileState(files.get(stateName(topic))!, prefix, topic);
  return files;
}
const hashSchema = z.string().regex(/^[a-f0-9]{64}$/), oidSchema = z.string().regex(/^[a-f0-9]{40}$/);
const prefixSchema = z.string().regex(/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/);
const controlSchema = z.object({ singleton: z.literal(true), repository: z.string(), prefix: prefixSchema, marker: z.string().uuid(),
  format: z.number().int(), baseline: oidSchema, projected: oidSchema, active: z.boolean(),
  database_identity: hashSchema.optional(), enrollment_pin: hashSchema.optional(), admission_digest: hashSchema.optional() }).strict();
const subjectControlSchema = controlSchema.extend({ format: z.literal(4), origin_database: hashSchema,
  database_identity: hashSchema, enrollment_pin: hashSchema, admission_digest: hashSchema });
const datedMetadata = z.object({ format: z.literal(1), prefix: prefixSchema, revision: oidSchema, baseline: oidSchema, projected: oidSchema,
  artifacts: z.record(z.string(), hashSchema), capture: hashSchema }).strict();
const legacyMatchedMetadata = z.object({ format: z.literal("lor-page-backup-1"),
  database: z.object({ host: z.string().startsWith("/"), port: z.number().int().positive().max(65535), database: z.string().min(1) }).strict(),
  repository: z.string(), dated: controlSchema, topic: controlSchema, topicRevision: oidSchema,
  inventory: z.record(z.string(), hashSchema), artifacts: z.record(z.string(), hashSchema) }).strict();

const expandedMetadata = legacyMatchedMetadata.extend({
  format: z.literal("lor-page-backup-2"), admission: TopicAdmissionEvidence, topicDirectories: z.array(z.string()).min(1),
});
const subjectMetadata = expandedMetadata.extend({
  format: z.literal("lor-page-backup-3"), topic: subjectControlSchema, admission: SubjectEvidence,
});
const matchedMetadata = z.discriminatedUnion("format", [legacyMatchedMetadata, expandedMetadata, subjectMetadata]);
function includesAdmissions(format: unknown) {
  return format === "lor-page-backup-2" || format === "lor-page-backup-3";
}

async function readSet(source: string): Promise<SetInfo> {
  check(path.isAbsolute(source) && await realpath(source) === source, "canonical backup required");
  const dir = await lstat(source); check(dir.isDirectory() && (dir.mode & 0o077) === 0, "private backup required");
  const m = JSON.parse((await privateRead(path.join(source, "COMPLETE.json"))).toString()), matched = m.format === "lor-page-backup-1" || includesAdmissions(m.format);
  check(matched || m.format === 1, "unknown backup format");
  if (matched) matchedMetadata.parse(m); else datedMetadata.parse(m);
  const names = matched ? ["dated/COMPLETE.json", "dated/database.dump", "dated/dated.bundle", "dated/files.json", "topic.bundle", "topic-files.json"] : ["database.dump", "dated.bundle", "files.json"];
  if (matched) { const directory = path.join(source, "dated"), s = await lstat(directory);
    check(s.isDirectory() && await realpath(directory) === directory && (s.mode & 0o077) === 0, "private dated directory required"); }
  check(m.artifacts && Object.keys(m.artifacts).sort().join() === names.sort().join(), "artifact inventory differs");
  for (const n of names) check(await artifactDigest(path.join(source, n)) === m.artifacts[n], "artifact hash differs");
  const d = matched ? JSON.parse((await privateRead(path.join(source, "dated/COMPLETE.json"))).toString()) : m;
  datedMetadata.parse(d);
  check(Object.keys(d.artifacts).sort().join() === ["database.dump", "dated.bundle", "files.json"].sort().join(), "dated artifact inventory differs");
  if (matched) {
    check(m.dated.format === 1 && m.topic.database_identity && m.topic.enrollment_pin, "invalid matched controls");
    check(m.dated?.repository === m.repository && m.topic?.repository === m.repository && m.dated.prefix !== m.topic.prefix &&
      !m.dated.prefix.startsWith(m.topic.prefix + "/") && !m.topic.prefix.startsWith(m.dated.prefix + "/"), "matched locations differ");
    for (const n of ["database.dump", "dated.bundle", "files.json"]) check(await artifactDigest(path.join(source, "dated", n)) === d.artifacts[n], "dated artifact differs");
    check(d.prefix === m.dated.prefix && d.baseline === m.dated.baseline && d.projected === m.dated.projected, "dated pointers differ");
  }
  const datedFiles = decodeFiles(await privateRead(path.join(source, matched ? "dated/files.json" : "files.json")), d.prefix, false);
  check(signature({ revision: d.revision, files: datedFiles }) === d.capture, "dated capture inventory differs");
  const listing = await exec("pg_restore", ["--list", path.join(source, matched ? "dated/database.dump" : "database.dump")], { env: { PATH: process.env.PATH, LANG: "C.UTF-8" } });
  check(!/\bSCHEMA - lor_topic_trial\b/.test(listing.stdout) && (matched || !/\bSCHEMA - lor_topic_writer\b/.test(listing.stdout)), "SQL needs the complete matched set");
  check(/\bSCHEMA - lor_dated_writer\b/.test(listing.stdout) && (!matched || /\bSCHEMA - lor_topic_writer\b/.test(listing.stdout)), "required writer schema missing");
  let topicFiles: Map<string, Buffer> | undefined;
  if (matched) {
    topicFiles = decodeFiles(await privateRead(path.join(source, "topic-files.json")), m.topic.prefix, true);
    const marker = JSON.parse(topicFiles.get(markerName(true))!.toString()), state = parseDatedFileState(topicFiles.get(stateName(true))!, m.topic.prefix, true);
    if (includesAdmissions(m.format)) validateTopicEvidence({ control: m.topic, members: m.admission.settled, admission: m.admission,
      marker, fileState: state, recoveryFormat: m.format });
    else check(m.topic.format === 2 && m.topic.admission_digest === undefined, "legacy topic control differs");
    if (includesAdmissions(m.format)) verifyDirectoryInventory(m.topicDirectories, topicFiles, m.topic.prefix);
    check(marker.database === fingerprint(m.database) && marker.repository === m.repository && marker.gitIdentity === state.directories?.[".git"], "source database or vault identity differs");
    const tables = [...listing.stdout.matchAll(/^\d+; \d+ \d+ TABLE (?!DATA |ATTACH )(\S+) (\S+) /gm)].map(r => r[1] + "." + r[2]).sort();
    check(isDeepStrictEqual(Object.keys(m.inventory).sort(), tables), "SQL inventory metadata differs");
    checkInventoryTables(m.inventory, m.format);
  }
  return { matched, source, dated: d, metadata: m, datedFiles,
    ...(topicFiles ? { topicFiles } : {}) };
}
async function populate(info: SetInfo, repository: string) {
  await mkdir(repository, { mode: 0o700 }); check(await realpath(repository) === repository, "canonical fresh vault required");
  await git(null, ["init", "--template=", "--initial-branch=recovered", repository]);
  await mkdir(path.join(repository, ".git/info"), { mode: 0o700 });
  const exclude = `/${info.dated.prefix}/days/\n/${info.dated.prefix}/weeks/\n` + (info.matched ? `/${info.metadata.topic.prefix}/topics/\n` + (includesAdmissions(info.metadata.format) ? `/${info.metadata.topic.prefix}/authored/\n` : "") : "");
  // Install local protection before any private working bytes.
  await privateWrite(path.join(repository, ".git/info/exclude"), exclude);
  await restoredProtection(info, repository);
  if (info.matched) await verifyTopicProtection(repository, info.metadata.topic.prefix, [], includesAdmissions(info.metadata.format));
  for (const topic of info.matched ? [false, true] : [false]) {
    const bundle = path.join(info.source, topic ? "topic.bundle" : info.matched ? "dated/dated.bundle" : "dated.bundle");
    await git(repository + "/.git", ["bundle", "verify", bundle]); await git(repository + "/.git", ["bundle", "unbundle", bundle]);
    const revision = topic ? info.metadata.topicRevision : info.dated.revision;
    check(typeof revision === "string" && /^[a-f0-9]{40}$/.test(revision), "invalid revision");
    await git(repository + "/.git", ["update-ref", ref(topic), revision]);
    if (topic) for (const name of info.metadata.topicDirectories ?? Object.keys(parseDatedFileState(info.topicFiles!.get(stateName(true))!, info.metadata.topic.prefix, true).directories!))
      await mkdir(path.join(repository, name), { recursive: true, mode: 0o700 });
    for (const [n, b] of topic ? info.topicFiles! : info.datedFiles) {
      await mkdir(path.dirname(path.join(repository, n)), { recursive: true, mode: 0o700 });
      await privateWrite(path.join(repository, n), b);
    }
    const c = topic ? info.metadata.topic : info.matched ? info.metadata.dated : {
      format: 1, prefix: info.dated.prefix, marker: JSON.parse(info.datedFiles.get(markerName(false))!.toString()).id,
      baseline: info.dated.baseline, projected: info.dated.projected, active: true };
    await verifyHistory(repository, c.prefix, { revision, files: topic ? info.topicFiles! : info.datedFiles }, c, topic, topic ? info.metadata.admission : undefined, info.metadata.format);
  }
  await restoredProtection(info, repository, true);
}
/** Validates hashes, paths, both bundles and every candidate/history without a database. */
export async function verifyPageBackup(source: string) {
  const info = await readSet(source), temp = await mkdtemp(path.join(tmpdir(), "lor-backup-verify-"));
  try { await populate(info, path.join(temp, "vault")); return { format: info.metadata.format, dated: info.dated.revision, topic: info.metadata.topicRevision ?? null }; }
  finally { await rm(temp, { recursive: true, force: true }); }
}
async function connection<T>(url: string, fn: (db: postgres.Sql) => Promise<T>) {
  const target = localDatabase(url), db = postgres({ ...target, username: userInfo().username, password: () => "", ssl: false, max: 1, prepare: false, fetch_types: false, onnotice: () => {} });
  try { await db.begin(tx => checkConnection(tx, target)); return await fn(db); } finally { await db.end(); }
}
async function relocatedTopicFiles(info: SetInfo, options: RestoreOptions) {
  const files = new Map(info.topicFiles!), marker = JSON.parse(info.topicFiles!.get(markerName(true))!.toString());
  const s = await lstat(options.repository + "/.git", { bigint: true });
  marker.database = fingerprint(localDatabase(options.databaseUrl)); marker.repository = options.repository; marker.gitIdentity = `${s.dev}:${s.ino}`;
  files.set(markerName(true), Buffer.from(JSON.stringify(marker)));
  const state = parseDatedFileState(info.topicFiles!.get(stateName(true))!, info.metadata.topic.prefix, true);
  check(state.format === 2 && state.prefix === info.metadata.topic.prefix && state.directories, "topic directory inventory missing");
  for (const name of Object.keys(state.directories)) {
    const directory = path.join(options.repository, name), d = await lstat(directory, { bigint: true });
    check(d.isDirectory() && await realpath(directory) === directory, "missing or aliased restored directory"); state.directories[name] = `${d.dev}:${d.ino}`;
  }
  files.set(stateName(true), Buffer.from(JSON.stringify(state)));
  return files;
}
async function rebindFiles(info: SetInfo, options: RestoreOptions) {
  if (!info.matched) return;
  const files = await relocatedTopicFiles(info, options);
  for (const n of [markerName(true), stateName(true)]) {
    const h = await open(path.join(options.repository, n), "r+");
    try { await h.truncate(0); await h.writeFile(files.get(n)!); await h.sync(); } finally { await h.close(); }
  }
  const statePath = path.join(options.repository, stateName(true));
  await syncDir(options.repository + "/.git"); await syncDir(path.dirname(statePath));
}
/** Restores only to an independently checked empty database and a new vault. Never projects Git onto SQL. */
export async function restorePageBackup(source: string, options: RestoreOptions, confirmation: string) {
  check(confirmation === RESTORE_CONFIRMATION, "explicit restore confirmation required");
  const info = await readSet(source), target = localDatabase(options.databaseUrl);
  if (info.matched) check(fingerprint(target) !== fingerprint(info.metadata.database) && options.repository !== info.metadata.repository, "independent restore required");
  check(path.isAbsolute(options.repository) && path.resolve(options.repository) === options.repository &&
    await realpath(path.dirname(options.repository)) === path.dirname(options.repository), "new canonical absolute vault required");
  const directories = includesAdmissions(info.metadata.format) ? info.metadata.topicDirectories : [];
  for (const name of [...info.datedFiles.keys(), ...(info.topicFiles?.keys() ?? []), ...directories])
    check(Buffer.byteLength(path.join(options.repository, name)) < 4096, "restored file path exceeds the destination limit");
  try { await lstat(options.repository); check(false, "fresh absent vault required"); }
  catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
  await connection(options.databaseUrl, async db => {
    const dump = path.join(source, info.matched ? "dated/database.dump" : "database.dump");
    await checkRestoreLocale(dump, db);
    await verifyPageBackup(source);
    await db.begin(async tx => {
      // A filtered SELECT cannot establish emptiness. PostgreSQL must reject it.
      await tx`SET LOCAL row_security = off`;
      const [owners] = await tx`SELECT to_regnamespace('lor_dated_writer') AS dated, to_regnamespace('lor_topic_writer') AS topic, to_regnamespace('lor_topic_trial') AS trial`;
      check(!owners?.dated && !owners?.topic && !owners?.trial, "restore target has ownership");
      const tables = await tx`SELECT schemaname, tablename FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema')`;
      for (const t of tables) { const [row] = await tx`SELECT EXISTS (SELECT 1 FROM ${tx(t.schemaname + "." + t.tablename)}) AS occupied`; check(!row?.occupied, "restore target contains data"); }
    });
    await populate(info, options.repository);
    await exec("pg_restore", ["--host", target.host, "--port", String(target.port), "--username", userInfo().username, "--no-password", "--dbname", target.database,
      "--clean", "--if-exists", "--no-owner", "--no-acl", "--exit-on-error", "--single-transaction", dump], { env: { PATH: process.env.PATH, LANG: "C.UTF-8" } });
    // Verify original controls and the entire captured SQL inventory before rebinding this copy.
    await withBackupLock(options.databaseUrl, async tx => {
      const { row: d } = await control(tx, false);
      check(d.prefix === info.dated.prefix && d.baseline === info.dated.baseline && d.projected === info.dated.projected, "restored dated control differs");
      if (info.matched) {
        const { row: t, admission } = await control(tx, true);
        check(isDeepStrictEqual(admission, info.metadata.admission), "restored approval or link history differs");
        check(isDeepStrictEqual(d, info.metadata.dated) && isDeepStrictEqual(t, info.metadata.topic) &&
          isDeepStrictEqual(await sqlInventory(tx), info.metadata.inventory), "restored SQL inventory differs");
      }
      for (const topic of info.matched ? [false, true] : [false]) {
        const c = topic ? (await control(tx, true)).row : d;
        check(!c.active || await (topic ? topicGuardsEnabled : datedGuardsEnabled)(tx), "restored active guards differ");
        const history = await verifyHistory(options.repository, c.prefix, { revision: topic ? info.metadata.topicRevision : info.dated.revision,
          files: topic ? info.topicFiles! : info.datedFiles }, c, topic, topic ? info.metadata.admission : undefined, info.metadata.format);
        await verifySqlGroup(tx, c, history, topic);
      }
      await rebindFiles(info, options);
      await tx`UPDATE lor_dated_writer.control SET repository = ${options.repository}`;
      if (info.matched) await tx`UPDATE lor_topic_writer.control SET repository = ${options.repository}, database_identity = ${fingerprint(target)}`;
    });
  });
  await validatePageBackup(source, options);
  return { databaseUrl: options.databaseUrl, repository: options.repository, datedPrefix: info.dated.prefix, topicPrefix: info.metadata.topic?.prefix ?? null };
}
/** Offline gate before serving. Pending publications remain pending; inactive SQL stays authoritative. */
export async function validatePageBackup(source: string, options: RestoreOptions) {
  const info = await readSet(source);
  await restoredProtection(info, options.repository, true);
  return withBackupLock(options.databaseUrl, async tx => {
    const d = await verified(tx, { ...options, prefix: info.dated.prefix }, false);
    check(d.capture.revision === info.dated.revision && signature(d.capture) === signature({ revision: info.dated.revision, files: info.datedFiles }), "restored dated files differ");
    if (info.matched) {
      const t = await verified(tx, { ...options, prefix: info.metadata.topic.prefix }, true);
      check(isDeepStrictEqual(t.admission, info.metadata.admission), "relocated approval or link history differs");
      check(t.capture.revision === info.metadata.topicRevision, "restored topic ref differs");
      if (includesAdmissions(info.metadata.format)) check(isDeepStrictEqual(t.capture.directories, info.metadata.topicDirectories), "restored directory inventory differs");
      for (const [n, b] of await relocatedTopicFiles(info, options)) {
        check(t.capture.files.get(n)?.equals(b), "restored topic file differs");
      }
      check(t.capture.files.size === info.topicFiles!.size, "restored file inventory differs");
      // Compare operational data as well as pages. Only the two relocation fields differ.
      const inventory = await sqlInventory(tx);
      delete inventory['lor_dated_writer.control']; delete inventory['lor_topic_writer.control'];
      const expected = { ...info.metadata.inventory }; delete expected['lor_dated_writer.control']; delete expected['lor_topic_writer.control'];
      check(isDeepStrictEqual(inventory, expected), "restored SQL differs");
      check(isDeepStrictEqual(d.control, { ...info.metadata.dated, repository: options.repository }) &&
        isDeepStrictEqual(t.control, { ...info.metadata.topic, repository: options.repository, database_identity: fingerprint(localDatabase(options.databaseUrl)) }), "relocated controls differ");
    }
    return { valid: true, datedActive: d.control.active, topicActive: info.matched ? info.metadata.topic.active : null };
  });
}
