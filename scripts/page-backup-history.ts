// Read-only backup validation. Never reconciles, projects SQL, or installs a working file.
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import type postgres from "postgres";
import { archiveGit as git, validateSnapshot, readSnapshot, type Snapshot } from "./page-archive.js";
import { WriterGit } from "./writer-git.js";
import { fingerprint, fileDigest, validDatedSlug } from "./dated-contract.js";
import { validTopicSlug } from "./topic-contract.js";
import { Manifest, Marker, verifyTopicHistory } from "./page-writer-core.js";
import { discoverTopicEvidence, subjectTextSnapshot, topicPath, validInstalledTopicSlug, validateTopicTransition, validateTopicEvidence } from "./topic-admission.js";
import { parseDatedFileState } from "./dated-files.js";

export function requireBackup(ok: unknown, message = "page backup differs"): asserts ok {
  if (!ok) throw new Error(message);
}
const oid = z.string().regex(/^[a-f0-9]{40}$/);
const manifestSchema = Manifest;
export type BackupManifest = z.infer<typeof manifestSchema>;
export type GroupCapture = { revision: string; files: Map<string, Buffer> };
export type GroupControl = { repository: string; prefix: string; marker: string; format: number; baseline: string; projected: string; active: boolean;
  database_identity?: string; origin_database?: string; enrollment_pin?: string; admission_digest?: string };
const members = (s: Snapshot) => s.pages.map(({ id, slug }) => ({ id, slug }));

/** Scheduled capture and offline decoding must accept the same relative paths. */
export function checkBackupPath(name: string, prefix: string, topic: boolean) {
  const parts = name.split("/"), group = topic ? "topic" : "dated";
  const privateFile = name === `.git/lor-${group}-writer.json` ||
    (parts.length === 3 && parts[0] === ".git" && parts[1] === `lor-${group}-files`);
  const visible = topic ? (name.startsWith(prefix + "/topics/") || name.startsWith(prefix + "/authored/"))
    : name.startsWith(prefix + "/days/") || name.startsWith(prefix + "/weeks/");
  requireBackup((privateFile || visible) && !name.includes("\0") && !name.includes("\\") &&
    Buffer.byteLength(name) < 4096 && Buffer.from(name).toString("utf8") === name &&
    parts.every((part, i) => part && part !== "." && part !== ".." && (i === 0 || part !== ".git") && Buffer.byteLength(part) <= 255),
    "unsafe captured path");
}

export async function verifyHistory(repository: string, prefix: string, capture: GroupCapture, control: GroupControl, topic: boolean, admission?: unknown, recoveryFormat?: string | number) {
  for (const name of capture.files.keys()) checkBackupPath(name, prefix, topic);
  const repo = repository + "/.git", store = new WriterGit(repo);
  const marker = Marker.parse(JSON.parse(capture.files.get(`.git/lor-${topic ? "topic" : "dated"}-writer.json`)!.toString()));
  requireBackup((topic ? [2,3,4].includes(control.format) : control.format === 1) && marker.format === (topic ? 2 : 1) && marker.id === control.marker && marker.prefix === prefix &&
    marker.baseline === control.baseline && oid.safeParse(control.baseline).success && oid.safeParse(control.projected).success &&
    Array.isArray(marker.heads) && marker.heads.length >= 1 && marker.heads.length <= 2 && marker.heads.every((h: unknown) => oid.safeParse(h).success) &&
    marker.heads.includes(capture.revision), "installation, marker or candidate inventory differs");
  requireBackup(!topic || marker.database === control.database_identity && marker.repository === control.repository && marker.originDatabase &&
    (control.format !== 4 || control.origin_database === marker.originDatabase), "topic origin differs");
  if (!control.active) requireBackup(marker.heads.length === 1 && marker.heads[0] === control.projected && capture.revision === control.projected, "inactive history differs");
  const states = new Map<string, { snapshot: Snapshot; manifest: BackupManifest }>();
  async function load(revision: string) {
    const cached = states.get(revision); if (cached) return cached;
    const files = await store.files(revision), parsed = manifestSchema.parse(JSON.parse(files.get(".lor/manifest.json")!));
    requireBackup(parsed.prefix !== undefined && parsed.sessions !== undefined, "missing installed manifest fields");
    const m = { ...parsed, prefix: parsed.prefix, sessions: parsed.sessions };
    requireBackup(m.format === (topic ? "lor-installed-topic-writer-1" : "lor-dated-writer-1") && m.prefix === prefix &&
      m.installation === (topic ? marker.id : undefined) && m.database === (topic ? marker.originDatabase : undefined), "history identity differs");
    const expected = new Set([".lor/manifest.json"]);
    const pages = m.pages.map(p => {
      requireBackup((topic ? validInstalledTopicSlug : validDatedSlug)(p.slug) && !p.in_digest && !p.entity_id && !p.intent_id, "invalid enrolled page");
      const name = topic ? topicPath(prefix,p.slug) : `${prefix}/${p.slug}.md`; expected.add(name); requireBackup(files.has(name), "missing body");
      return { ...p, body: files.get(name)! };
    });
    const versions = m.versions.map(v => {
      const p = pages.find(p => p.id === v.page_id); requireBackup(p, "orphan history");
      if (v.version === p.head_version) return { ...v, body: p.body };
      const name = `.lor/history/${v.page_id}/${v.version}.md`; expected.add(name); requireBackup(files.has(name), "missing retained body");
      return { ...v, body: files.get(name)! };
    });
    requireBackup(files.size === expected.size && [...files.keys()].every(n => expected.has(n)), "extra history paths");
    const snapshot = validateSnapshot({ pages, versions });
    requireBackup(!m.admission || topic && m.parent, "admission only belongs to an installed direct child");
    requireBackup(new Set(m.receipts.map(r => r.id)).size === m.receipts.length && m.receipts.every(r => pages.some(p => p.id === r.page_id && p.slug === r.request.slug && p.head_version >= r.version)), "invalid receipts");
    requireBackup(new Set(m.sessions.map(s => s.id)).size === m.sessions.length && new Set(m.sessions.map(s => s.slug)).size === m.sessions.length &&
      m.sessions.every(s => pages.some(p => p.slug === s.slug && p.head_version === s.version)), "invalid sessions");
    requireBackup((await git(repo, ["rev-list", "--parents", "-n", "1", revision])).toString().trim() === [revision, m.parent].filter(Boolean).join(" "), "ancestry differs");
    const state = { snapshot, manifest: m }; states.set(revision, state); return state;
  }
  for (const head of new Set([...marker.heads, capture.revision, control.projected])) {
    const chain = [], seen = new Set<string>(); let next: string | null = head;
    while (next) {
      requireBackup(!seen.has(next), "cyclic history"); seen.add(next);
      const s = await load(next); chain.push(s);
      if (next === control.baseline) { requireBackup(s.manifest.parent === null && !s.manifest.receipts.length, "invalid baseline"); break; }
      next = s.manifest.parent;
    }
    requireBackup(seen.has(control.baseline), "candidate does not descend from baseline");
    chain.reverse();
    for (let i = 1; i < chain.length; i++) {
      const a = chain[i - 1]!, b = chain[i]!;
      if (topic) { validateTopicTransition({snapshot:a.snapshot,...a.manifest},{snapshot:b.snapshot,...b.manifest},marker.id,verifyTopicHistory); continue; }
      requireBackup((topic ? isDeepStrictEqual(members(a.snapshot), members(b.snapshot)) : members(a.snapshot).every(p => b.snapshot.pages.some(q => q.id === p.id && q.slug === p.slug))) &&
        isDeepStrictEqual(b.manifest.receipts.slice(0, a.manifest.receipts.length), a.manifest.receipts), "membership or receipts changed");
      verifyTopicHistory(a.snapshot, b.snapshot);
    }
    if (head !== control.projected) requireBackup(seen.has(control.projected), "candidate excludes SQL projection");
  }
  if (marker.heads.length === 2) requireBackup(states.get(marker.heads[1]!)?.manifest.parent === marker.heads[0], "publication candidates are not ordered neighbors");
  if (topic) requireBackup(fingerprint(states.get(control.baseline)!.snapshot) === control.enrollment_pin, "topic enrollment pin differs");
  const prior = states.get(control.projected)!;
  if (!topic) validateTopicEvidence({group:"dated",control,recoveryFormat,members:members(prior.snapshot),marker,
    fileState:parseDatedFileState(capture.files.get(".git/lor-dated-files/state.json")!,prefix,false)});
  if (topic) {
    const proof = validateTopicEvidence({control,members:members(prior.snapshot),admission,marker,recoveryFormat,
      fileState:parseDatedFileState(capture.files.get(".git/lor-topic-files/state.json")!,prefix,true)});
    requireBackup(!proof.pending,"pending admission cannot be captured");
    requireBackup(!proof.evidence || isDeepStrictEqual(proof.evidence.initial,members(states.get(control.baseline)!.snapshot)),"initial evidence differs from baseline");
    const actual = [...states].filter(([,s]) => s.manifest.admission).map(([child,s]) => ({approval:s.manifest.admission!,child}));
    const expected = proof.evidence?.records.filter(r => r.child) ?? [];
    requireBackup(!proof.evidence || proof.evidence.records.every(r => states.has(r.approval.parent) &&
      isDeepStrictEqual(members(states.get(r.approval.parent)!.snapshot),r.approval.priorMembers)),"approval parents differ from captured history");
    requireBackup(actual.length === expected.length && actual.every(r => expected.some(e => e.child === r.child && isDeepStrictEqual(e.approval,r.approval))),"history lacks independent admission authority");
  }
  const history = { marker, prior, head: states.get(capture.revision)!, states };
  verifyFileState(prefix, capture, control, history, topic);
  return history;
}
export async function verifySqlGroup(tx: postgres.TransactionSql, control: GroupControl, history: Awaited<ReturnType<typeof verifyHistory>>, topic: boolean) {
  const schema = topic ? "lor_topic_writer" : "lor_dated_writer";
  const rows = await tx`SELECT id, slug FROM ${tx.unsafe(schema + ".member")} ORDER BY slug COLLATE "C"`;
  requireBackup(isDeepStrictEqual(rows.map(({ id, slug }) => ({ id, slug })), members(history.prior.snapshot)), "SQL membership differs");
  if (control.active) {
    const snapshot = await readSnapshot(tx, undefined, topic ? rows.map(p => p.id) : undefined);
    const selected = topic ? snapshot : { pages: snapshot.pages.filter(p => /^(days|weeks)\//.test(p.slug)),
      versions: snapshot.versions.filter(v => snapshot.pages.some(p => /^(days|weeks)\//.test(p.slug) && p.id === v.page_id)) };
    let text = selected;
    if (topic && control.format === 4) {
      const proof = await discoverTopicEvidence(tx);
      requireBackup(proof.format === 4 && proof.control.active && !proof.pending &&
        proof.control.admission_digest === control.admission_digest && proof.control.marker === control.marker,
        "subject controls differ");
      text = subjectTextSnapshot(selected, proof.links);
    }
    requireBackup(fingerprint(text) === fingerprint(history.prior.snapshot), "SQL projection differs");
  }
}

/** Validate progress without importing a draft or finishing an interrupted file operation. */
function verifyFileState(prefix: string, capture: GroupCapture, control: GroupControl,
  history: { marker: z.infer<typeof Marker>; head: { snapshot: Snapshot; manifest: BackupManifest }; states: Map<string, { snapshot: Snapshot; manifest: BackupManifest }> }, topic: boolean) {
  const state = parseDatedFileState(capture.files.get(`.git/lor-${topic ? "topic" : "dated"}-files/state.json`)!, prefix, topic);
  const previous = history.head.manifest.parent, prepared = history.marker.heads.length === 2 && history.marker.heads[0] === capture.revision;
  // A prepared successor has not touched files. Once the ref moves, file install can lag by one parent.
  requireBackup(state.revision === capture.revision || !prepared && control.active && control.projected !== capture.revision && state.revision === previous,
    "stale or inconsistent file revision");
  requireBackup(!state.pending || !prepared && control.active && state.revision !== capture.revision && state.pending.revision === capture.revision,
    "pending file revision differs");
  const old = history.states.get(state.revision); requireBackup(old, "unknown file revision");
  const digests = (snapshot: Snapshot) => Object.fromEntries(snapshot.pages.map(p => [p.slug, fileDigest(p.body)]));
  const before = digests(old.snapshot), after = digests(history.head.snapshot);
  requireBackup(Object.keys(before).every(slug => Object.hasOwn(state.synced, slug)) &&
    Object.entries(state.synced).every(([slug, hash]) => hash === before[slug] || hash === after[slug]), "synchronized file inventory differs");
  if (state.revision === capture.revision) requireBackup(isDeepStrictEqual(state.synced, after), "synchronized file inventory differs");
  if (state.pending) {
    const p = state.pending;
    requireBackup(p.target === after[p.slug] && p.expected === (before[p.slug] ?? null) &&
      state.synced[p.slug] === before[p.slug] && new Set(p.captures).size === p.captures.length, "pending file digests differ");
  }
  if (topic) for (const name of ["", ".git", ".git/lor-topic-files", ...history.head.snapshot.pages.map(p => topicPath(prefix,p.slug).slice(0,topicPath(prefix,p.slug).lastIndexOf("/")))])
    requireBackup(Object.hasOwn(state.directories!, name), "incomplete topic directory inventory");
}
