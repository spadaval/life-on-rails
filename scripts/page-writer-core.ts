// Shared Git-first publisher. Instantiated only by explicit topic or dated operator entrypoints.
import { constants } from "node:fs";
import { lstat, mkdir, open, readFile, realpath, rename, writeFile, type FileHandle } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { userInfo } from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import postgres from "postgres";
import { z } from "zod";
import { canAmendPage } from "../src/server/memory/pageAmendment.js";
import { Refused } from "../src/server/errors.js";
import type { CreatePageInput, PageView, UpdatePageInput, UpdateResult } from "../src/server/memory/pages.js";
import { ArchiveRefusal, ArchivePage, ArchiveVersion, archiveGit as git, checkConnection, localDatabase,
  readSnapshot, validateSnapshot, type Snapshot } from "./page-archive.js";

import { TOPIC_CONFIRMATION, validTopicSlug, verifyTopicProtection } from "./topic-contract.js";
import {
  admissionDigest, admissionText, TopicAdmission, SubjectAdmission, PublisherAdmission, validateTopicTransition,
  discoverTopicEvidence, readWriterControls, topicPath, validInstalledTopicSlug, validateSelection, validateSubjectSelection,
  makeAdmission, makeSubjectAdmission, ADMISSION_CONFIRMATION, SUBJECT_CONFIRMATION, sortTopicMembers,
  reserveAdmission, finishAdmission, saveAdmission, subjectTextSnapshot,
  type AdmissionSelection, type SubjectSelection, type AdmissionEvidence,
} from "./topic-admission.js";
import { checkReviewedSubjects } from "./subject-links.js";
import { readPublishedPages } from "./subject-boundary.js";
import { WriterGit } from "./writer-git.js";
import { DATED_REF, DATED_CONFIRMATION, validDatedSlug, fingerprint, type DatedMode, type FileSession, type FileContext } from "./dated-contract.js";

export const TOPIC_REF = "refs/lor/topic-pages";
const ZERO = "0".repeat(40), MARKER = "lor-topic-rehearsal-1\n";
const oid = z.string().regex(/^[a-f0-9]{40}$/);
export const WriterOperation = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9:._-]{0,127}$/);
const Request = z.object({
  slug: z.string(), via: z.enum(["ui", "agent", "seed"]), sourceRef: z.string().nullable(), note: z.string().nullable(),
  base: z.number().int().positive().optional(), body: z.string().optional(), find: z.string().optional(),
  replace: z.string().optional(), append: z.string().optional(), title: z.string().optional(),
}).strict();
const CreateRequest = z.object({ kind: z.literal("create"), slug: z.string(), title: z.string(), body: z.string(), via: z.enum(["ui", "agent", "seed"]), sourceRef: z.string().nullable(), note: z.string().nullable() }).strict();
const FileRequest = Request.extend({ via: z.literal("file") });
const Session = z.object({ id: WriterOperation, slug: z.string(), version: z.number().int().positive(), base: oid }).strict();
const Receipt = z.object({ id: WriterOperation, request: z.union([Request, CreateRequest, FileRequest]), page_id: ArchivePage.shape.id, version: ArchivePage.shape.head_version }).strict();
export const Manifest = z.object({
  format: z.enum(["lor-topic-writer-1", "lor-dated-writer-1", "lor-installed-topic-writer-1"]), parent: oid.nullable(),
  installation: z.string().uuid().optional(), database: z.string().optional(),
  prefix: z.string().optional(), sessions: z.array(Session).optional(),
  pages: z.array(ArchivePage.omit({ body: true })), versions: z.array(ArchiveVersion.omit({ body: true })),
  receipts: z.array(Receipt), admission: PublisherAdmission.optional(),
}).strict();
type Receipt = z.infer<typeof Receipt>;
interface State { snapshot: Snapshot; receipts: Receipt[]; parent: string | null; sessions?: FileSession[]; admission?: PublisherAdmission }
export interface Member { id: string; slug: string }
export interface TrialOptions {
  databaseUrl: string;
  /** A new disposable repository made by createTrialRepository, always explicit and absolute. */
  repository: string;
  /** Deterministic fault boundary for the rehearsal, never a retry mechanism. */
  boundary?: (point: "before-ref" | "after-ref" | "after-projection" | "after-commit", tx?: postgres.TransactionSql) => Promise<void>;
}
export type CoreOptions = Omit<TrialOptions, "boundary"> & {
  dated?: DatedMode;
  topic?: DatedMode & { testSubjects?: true; restore?: { databaseUrl: string; repository: string } };
  boundary?: (point: "before-ref" | "after-ref" | "after-projection" | "after-commit" | "after-files" | "after-journal" | "after-control" | "before-control-commit" | "before-reservation" | "after-reservation", tx?: postgres.TransactionSql) => Promise<void>;
};
function requireThat(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Refused("topic-writer-unavailable", message);
}
function members(snapshot: Snapshot): Member[] { return snapshot.pages.map(({ id, slug }) => ({ id, slug })); }
// Keep storage diagnostics out of the API. Caller validation, page errors
// and errors from a caller's read callback retain their original contracts.
function unavailable(err: unknown): never {
  if (err instanceof Refused) throw err;
  // Do not turn a programming error into a routine storage refusal.
  if (!(err instanceof ArchiveRefusal || err instanceof z.ZodError || err instanceof SyntaxError ||
    (err instanceof Error && "code" in err && typeof err.code === "string"))) throw err;
  throw new Refused("topic-writer-unavailable",
    err instanceof ArchiveRefusal ? err.message : "the topic store could not be verified");
}
function readGroup(tx: postgres.TransactionSql, group: Member[]) {
  return readSnapshot(tx, undefined, group.map((p) => p.id)).catch(unavailable);
}
function eligible(snapshot: Snapshot) {
  return snapshot.pages.filter((p) => p.slug.startsWith("topics/") && !p.entity_id && !p.intent_id && !p.in_digest);
}
function validateGroup(snapshot: Snapshot): Snapshot {
  const parsed = validateSnapshot(snapshot);
  requireThat(parsed.pages.length > 0 && eligible(parsed).length === parsed.pages.length, "only non-digest unbound topics can enroll");
  return parsed;
}
/** An editor can fold its latest burst of typing into the next head. No
 * other publication may erase or rewrite a retained version. */
export function verifyTopicHistory(before: Snapshot, after: Snapshot) {
  const versions = new Map(after.versions.map(v => [v.page_id + "/" + v.version, v]));
  const previousHeads = new Map(before.pages.map(p => [p.id, p.head_version]));
  const heads = new Map(after.pages.map(p => [p.id, p.head_version]));
  for (const p of before.pages) {
    const head = heads.get(p.id);
    requireThat(head === p.head_version || head === p.head_version + 1, "unexpected topic version sequence");
  }
  for (const old of before.versions) {
    const retained = versions.get(old.page_id + "/" + old.version);
    if (retained && isDeepStrictEqual(retained, old)) continue;
    const next = versions.get(old.page_id + "/" + (old.version + 1));
    requireThat(!retained && next && previousHeads.get(old.page_id) === old.version &&
      heads.get(old.page_id) === next.version && next.source_ref === old.source_ref && next.note === old.note &&
      canAmendPage(old, next, Date.parse(next.created_at) - Date.parse(old.created_at)),
      "a retained topic version changed or disappeared");
  }
}
function canonical(input: UpdatePageInput, file = false) {
  const schema = file ? FileRequest : Request;
  schema.extend({ sourceRef: Request.shape.sourceRef.optional(), note: Request.shape.note.optional(),
    dryRun: z.boolean().optional() }).parse(input);
  return schema.parse({ slug: input.slug, via: input.via, sourceRef: input.sourceRef ?? null, note: input.note ?? null,
    ...(input.base === undefined ? {} : { base: input.base }), ...(input.body === undefined ? {} : { body: input.body }),
    ...(input.find === undefined ? {} : { find: input.find }), ...(input.replace === undefined ? {} : { replace: input.replace }),
    ...(input.append === undefined ? {} : { append: input.append }), ...(input.title === undefined ? {} : { title: input.title }) });
}

/** Claims a new directory; never initializes or repurposes an existing checkout. */
export async function createTrialRepository(repository: string): Promise<void> {
  requireThat(path.isAbsolute(repository) && path.normalize(repository) === repository && repository !== "/", "an explicit new absolute repository is required");
  await mkdir(repository, { mode: 0o700 });
  await git(null, ["init", "--template=", "--initial-branch=trial", repository]);
  await writeFile(path.join(repository, ".git/lor-topic-rehearsal"), MARKER, { flag: "wx", mode: 0o600 });
}

// Installed only on explicit enrollment, never on open/startup. These coordinate older app
// processes, not a database owner who can deliberately drop triggers or spoof the writer GUC.
function guardDDL(dated: boolean, topic = false) {
  const schema = dated ? "lor_dated_writer" : topic ? "lor_topic_writer" : "lor_topic_trial", trigger = dated ? "lor_dated" : "lor_topic";
  return `
CREATE SCHEMA ${schema};
CREATE TABLE ${schema}.control (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton), repository text NOT NULL,
  ${dated || topic ? `prefix text NOT NULL, marker text NOT NULL, format integer NOT NULL DEFAULT ${topic ? 2 : 1} CHECK (format = ${topic ? 2 : 1}),` : ""}
  ${topic ? "database_identity text NOT NULL, enrollment_pin text NOT NULL," : ""}
  baseline text, projected text, active boolean NOT NULL DEFAULT true
);
CREATE TABLE ${schema}.member (id uuid PRIMARY KEY, slug text UNIQUE NOT NULL);
CREATE FUNCTION ${schema}.guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE affected boolean;
BEGIN
  IF NOT (SELECT active FROM ${schema}.control) THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  IF TG_OP = 'TRUNCATE' THEN affected := true;
  ELSIF TG_TABLE_NAME = 'page' THEN
    affected := ${dated ? "OLD.slug LIKE 'days/%' OR NEW.slug LIKE 'days/%' OR OLD.slug LIKE 'weeks/%' OR NEW.slug LIKE 'weeks/%' OR" : ""}
      EXISTS (SELECT 1 FROM ${schema}.member m
      WHERE m.id IN (OLD.id, NEW.id) OR m.slug IN (OLD.slug, NEW.slug));
  ELSE
    affected := EXISTS (SELECT 1 FROM ${schema}.member m WHERE m.id IN (OLD.page_id, NEW.page_id));
  END IF;
  IF affected AND current_setting('${schema}.writing', true) IS DISTINCT FROM txid_current()::text THEN
    RAISE EXCEPTION 'enrolled ${dated ? "page" : "topic"} requires the Git writer' USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
CREATE TRIGGER ${trigger}_guard BEFORE INSERT OR UPDATE OR DELETE ON public.page
  FOR EACH ROW EXECUTE FUNCTION ${schema}.guard();
CREATE TRIGGER ${trigger}_guard BEFORE INSERT OR UPDATE OR DELETE ON public.page_version
  FOR EACH ROW EXECUTE FUNCTION ${schema}.guard();
CREATE TRIGGER ${trigger}_truncate BEFORE TRUNCATE ON public.page
  FOR EACH STATEMENT EXECUTE FUNCTION ${schema}.guard();
CREATE TRIGGER ${trigger}_truncate BEFORE TRUNCATE ON public.page_version
  FOR EACH STATEMENT EXECUTE FUNCTION ${schema}.guard();`;
}
const GUARDS = guardDDL(false), DATED_GUARDS = guardDDL(true), TOPIC_GUARDS = guardDDL(false, true);
export const Marker = z.object({ format: z.union([z.literal(1), z.literal(2)]),
  database: z.string().regex(/^[a-f0-9]{64}$/).optional(), originDatabase: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  repository: z.string().optional(), gitIdentity: z.string().regex(/^[0-9]+:[0-9]+$/).optional(),
  id: z.string().uuid(), prefix: z.string(), baseline: oid.nullable(), heads: z.array(oid).max(2),
}).strict().superRefine((marker, context) => {
  const fields = [marker.database, marker.originDatabase, marker.repository, marker.gitIdentity];
  if (marker.format === 1 ? fields.some(v => v !== undefined) : fields.some(v => v === undefined))
    context.addIssue({ code: "custom", message: "marker fields differ from their persisted format" });
});
type Marker = z.infer<typeof Marker>;

/** Explicit marker installation for an existing ordinary vault. Never initializes Git. */
export async function markDatedRepository(repository: string, prefix: string, confirmation: string, topicDatabaseUrl?: string) {
  requireThat(confirmation === (topicDatabaseUrl ? TOPIC_CONFIRMATION : DATED_CONFIRMATION), "explicit enrollment confirmation is required");
  const databaseIdentity = topicDatabaseUrl ? fingerprint(localDatabase(topicDatabaseUrl)) : undefined;
  requireThat(path.isAbsolute(repository) && path.normalize(repository) === repository && await realpath(repository) === repository,
    "a canonical existing vault is required");
  requireThat(/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(prefix), "a clean relative prefix is required");
  if (topicDatabaseUrl) await verifyTopicProtection(repository, prefix);
  const directory = await open(path.join(repository, ".git"), constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    const repo = `/proc/${process.pid}/fd/${directory.fd}`;
    requireThat((await git(repo, ["rev-parse", "--is-bare-repository"])).toString().trim() === "false", "an ordinary vault checkout is required");
    const file = await open(`${repo}/${topicDatabaseUrl ? "lor-topic-writer.json" : "lor-dated-writer.json"}`, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    try { await file.writeFile(JSON.stringify({ format: topicDatabaseUrl ? 2 : 1, ...(topicDatabaseUrl ? { database: databaseIdentity, originDatabase: databaseIdentity, repository, gitIdentity: `${(await directory.stat({ bigint: true })).dev}:${(await directory.stat({ bigint: true })).ino}` } : {}), id: randomUUID(), prefix, baseline: null, heads: [] })); await file.sync(); }
    finally { await file.close(); }
    await directory.sync();
  } finally { await directory.close(); }
}

/** The writer and the read-only journal command require the same four live triggers. */
export async function topicGuardsEnabled(tx: postgres.TransactionSql) { return guardsEnabled(tx, false, true); }
export async function datedGuardsEnabled(tx: postgres.TransactionSql) {
  return guardsEnabled(tx, true);
}
async function guardsEnabled(tx: postgres.TransactionSql, dated: boolean, topic = false) {
  const schema = dated ? "lor_dated_writer" : topic ? "lor_topic_writer" : "lor_topic_trial", prefix = dated ? "lor_dated" : "lor_topic";
  const body = guardDDL(dated, topic).split("AS $$")[1]!.split("$$;")[0]!;
  const rows = await tx`SELECT c.relname, t.tgname, t.tgtype, t.tgenabled,
    n.nspname, p.proname, p.prosrc, p.prosecdef, p.pronargs, p.prorettype = 'trigger'::regtype AS returns_trigger,
    l.lanname, t.tgnargs, t.tgqual IS NULL AND cardinality(t.tgattr) = 0 AS unconditional
    FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_proc p ON p.oid = t.tgfoid JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_language l ON l.oid = p.prolang
    WHERE t.tgrelid IN ('public.page'::regclass, 'public.page_version'::regclass)
      AND t.tgname IN (${prefix + '_guard'}, ${prefix + '_truncate'})`;
  return rows.length === 4 && ["page", "page_version"].every(table =>
    [[prefix + "_guard", 31], [prefix + "_truncate", 34]].every(([name, type]) => rows.some(r =>
      r.relname === table && r.tgname === name && r.tgtype === type && r.tgenabled === "O" &&
      r.nspname === schema && r.proname === "guard" && r.prosrc === body && !r.prosecdef &&
      r.pronargs === 0 && r.returns_trigger && r.lanname === "plpgsql" && r.tgnargs === 0 && r.unconditional)));
}

export class PageWriter {
  private constructor(private db: postgres.Sql, private opts: CoreOptions, private directory: FileHandle, private identity: { dev: bigint; ino: bigint }) {}
  private get schema() { return this.opts.dated ? "lor_dated_writer" : this.opts.topic ? "lor_topic_writer" : "lor_topic_trial"; }
  private get mode() { return this.opts.dated ?? this.opts.topic; }
  private get confirmation() { return this.opts.topic ? TOPIC_CONFIRMATION : DATED_CONFIRMATION; }
  private get databaseIdentity() { return fingerprint(localDatabase(this.opts.databaseUrl)); }
  private get markerName() { return this.opts.topic ? "lor-topic-writer.json" : "lor-dated-writer.json"; }
  private get privateRef() { return this.opts.dated ? DATED_REF : TOPIC_REF; }
  private objects?: WriterGit;
  private states = new Map<string, State>();
  private markerId?: string;
  private historyDatabase?: string;
  private get store() { return this.objects ??= new WriterGit(this.repo); }
  private validate(snapshot: Snapshot) {
    if (!this.opts.dated) {
      const parsed = this.opts.topic ? validateSnapshot(snapshot) : validateGroup(snapshot);
      if (this.opts.topic) requireThat(parsed.pages.length && parsed.pages.every(p => validInstalledTopicSlug(p.slug) && !p.entity_id && !p.intent_id && !p.in_digest), "unsupported topic path");
      return parsed;
    }
    const parsed = validateSnapshot(snapshot);
    requireThat(parsed.pages.every(p => validDatedSlug(p.slug) && !p.entity_id && !p.intent_id && !p.in_digest), "only valid unbound non-digest days and ISO weeks can enroll");
    return parsed;
  }
  private get repo() { return `/proc/${process.pid}/fd/${this.directory.fd}`; }
  private async location() {
    const now = await lstat(path.join(this.opts.repository, ".git"), { bigint: true });
    requireThat(now.dev === this.identity.dev && now.ino === this.identity.ino, "publisher repository moved");
    if (this.opts.topic) {
      await verifyTopicProtection(this.opts.repository, this.opts.topic.prefix);
      try { await lstat(`${this.repo}/lor-topic-rehearsal`); requireThat(false, "trial repository cannot be an installation"); }
      catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
    }
    if (!this.mode) {
      const marker = await open(`${this.repo}/lor-topic-rehearsal`, constants.O_RDONLY | constants.O_NOFOLLOW);
      try { requireThat((await marker.stat()).isFile() && await marker.readFile("utf8") === MARKER, "foreign trial repository"); }
      finally { await marker.close(); }
    }
  }
  private async ref(): Promise<string> {
    await this.location().catch(unavailable);
    const value = await this.verifyRef().catch(unavailable);
    requireThat(value, "private ref is missing");
    if (this.mode) requireThat((await this.marker().catch(unavailable)).heads.at(-1) === value, "private ref changed outside the publisher");
    return value;
  }
  private verifyRef(expected?: string | null) {
    return PageWriter.privateRevision(this.repo, this.privateRef, expected);
  }
  private static async privateRevision(repo: string, privateRef: string, expected?: string | null): Promise<string | null> {
    // for-each-ref omits a dangling symbolic ref. Check the loose reference too,
    // and never let a symlinked refs directory redirect the publisher's writes.
    for (const dir of ["refs", "refs/lor"]) {
      try { requireThat((await lstat(`${repo}/${dir}`)).isDirectory(), "unsafe private ref directory"); }
      catch (err) { if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err; }
    }
    let loose: FileHandle | undefined;
    try {
      loose = await open(`${repo}/${privateRef}`, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      requireThat((await loose.stat()).isFile(), "unsafe private ref file");
      requireThat(/^[a-f0-9]{40}\n?$/.test(await loose.readFile("utf8")), "symbolic or malformed private ref");
    } catch (err) { if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err; }
    finally { await loose?.close(); }
    const lines = (await git(repo, ["for-each-ref", "--format=%(refname) %(objectname) %(symref)", privateRef]))
      .toString().trim().split("\n").filter(Boolean);
    requireThat(lines.length <= 1, "unexpected private ref inventory");
    let value: string | null = null;
    if (lines.length) {
      const match = /^(\S+) ([a-f0-9]{40})$/.exec(lines[0]!);
      requireThat(match && match[1] === privateRef, "symbolic or unexpected private ref");
      value = match[2]!;
    }
    if (expected !== undefined) requireThat(value === expected, "private ref changed before publication");
    return value;
  }
  /** Read only the IDs and slugs that can veto a conflicting SQL row.
   * A prepared admission lives in the marker before its ref is advanced.
   * Neither source can grant ownership or authorize a recovery here. */
  static async topicRefClaims(repository: string, journal?: { marker: string; prefix: string; baseline: string }) {
    requireThat(path.isAbsolute(repository) && await realpath(repository) === repository, "canonical vault required");
    const dir = await open(path.join(repository, ".git"), constants.O_DIRECTORY | constants.O_NOFOLLOW);
    try {
      const repo = `/proc/${process.pid}/fd/${dir.fd}`;
      if (journal) {
        const marker = await PageWriter.readMarkerFile(repo, "lor-dated-writer.json");
        requireThat(marker.format === 1 && marker.id === journal.marker && marker.prefix === journal.prefix &&
          marker.baseline === journal.baseline, "journal location differs from its marker");
      }
      const read = async (revision: string) => {
        const manifest = Manifest.parse(JSON.parse((await git(repo, ["cat-file", "blob", revision + ":.lor/manifest.json"])).toString("utf8")));
        requireThat(manifest.format === "lor-installed-topic-writer-1", "unexpected topic ref");
        return manifest;
      };
      const marker = await PageWriter.readMarkerFile(repo, "lor-topic-writer.json").catch(() => null);
      // Inspect both records independently. A malformed ref or unreadable
      // tip must not hide the child which the marker has already prepared.
      const recorded = marker?.format === 2 ? marker.heads : [];
      let head: string | null = null;
      try { head = await PageWriter.privateRevision(repo, TOPIC_REF); }
      catch (error) { if (!recorded.length) throw error; }
      const revisions = new Set(head ? [head, ...recorded] : recorded);
      if (!revisions.size) return null;
      let identity: Pick<z.infer<typeof Manifest>, "installation" | "prefix"> | undefined;
      const members = new Map<string, Member>();
      for (const revision of revisions) {
        const manifest = await read(revision).catch(() => null);
        if (!manifest) continue;
        if (revision !== head && (!marker || manifest.installation !== marker.id || manifest.prefix !== marker.prefix)) continue;
        identity ??= { installation: manifest.installation, prefix: manifest.prefix };
        for (const { id, slug } of manifest.pages) members.set(id + ":" + slug, { id, slug });
      }
      requireThat(identity, "no readable topic revision");
      return { head, ...identity, members: [...members.values()] };
    } finally { await dir.close(); }
  }
  private static async readMarkerFile(repo: string, name: string) {
    const handle = await open(`${repo}/${name}`, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await handle.stat();
      requireThat(stat.isFile() && stat.nlink === 1, "invalid publisher marker");
      return Marker.parse(JSON.parse(await handle.readFile("utf8")));
    } finally { await handle.close(); }
  }
  private async marker(): Promise<Marker> {
    const marker = await PageWriter.readMarkerFile(this.repo, this.markerName);
    requireThat(marker.prefix === this.mode?.prefix && marker.format === (this.opts.topic ? 2 : 1) && marker.database === (this.opts.topic ? fingerprint(localDatabase(this.opts.topic.restore?.databaseUrl ?? this.opts.databaseUrl)) : undefined) &&
      (!this.opts.topic || marker.repository === (this.opts.topic.restore?.repository ?? this.opts.repository) &&
        (this.opts.topic.restore || marker.gitIdentity === `${this.identity.dev}:${this.identity.ino}`) && marker.originDatabase) && (!this.markerId || marker.id === this.markerId), "dated marker changed");
    return marker;
  }
  private async allowPublication(previous: string | null, revision: string) {
    const marker = await this.marker().catch(unavailable);
    requireThat(previous === null ? marker.baseline === null : marker.heads.includes(previous), "publication differs from pinned marker");
    marker.heads = previous ? [previous, revision] : [revision];
    if (!previous) marker.baseline = revision;
    await this.writeMarker(marker);
  }
  private async writeMarker(marker: Marker) {
    const temporary = `${this.repo}/lor-dated-${randomUUID()}.tmp`;
    const file = await open(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    try { await file.writeFile(JSON.stringify(marker)); await file.sync(); } finally { await file.close(); }
    await this.location();
    await rename(temporary, `${this.repo}/${this.markerName}`); await this.directory.sync();
  }
  private async settlePublication(revision: string) {
    if (!this.mode) return;
    const marker = await this.marker().catch(unavailable);
    requireThat(marker.heads.at(-1) === revision, "publication journal differs");
    await this.writeMarker({ ...marker, heads: [revision] });
  }
  // Verify the journal and its predecessor before deciding whether to
  // publish. A serving inventory check can use this proof without applying it.
  private async preparedPublication(tx: postgres.TransactionSql, baseline: string | null, projected: string | null) {
    if (!this.mode) return;
    const marker = await this.marker().catch(unavailable), current = await this.verifyRef();
    const candidate = marker.heads.at(-1);
    if (baseline === null && current === null && candidate) {
      const state = await this.load(candidate).catch(unavailable);
      requireThat(state.parent === null && candidate === marker.baseline && !state.receipts.length && !state.sessions?.length, "invalid prepared enrollment");
      return { candidate, previous: ZERO };
    } else if (marker.heads.length === 2) {
      requireThat(baseline && projected && candidate, "invalid prepared publication");
      const chain = await this.chain(candidate, baseline);
      requireThat(chain.has(projected), "prepared publication differs from SQL projection");
      requireThat(chain.get(candidate)?.parent === marker.heads[0], "publication candidates are not neighbors");
      // Ordinary recovery must not promote an admission after a partial SQL
      // restore. Check the whole candidate chain before moving either pointer.
      if (this.opts.topic) await this.checkAdmissionHistory(tx, chain);
      if (current === marker.heads[0]) {
        // A second interrupted transaction may have rolled back its SQL repair of the first.
        // The chain check allows older ancestors. SQL at the child proves the ref moved backwards.
        requireThat(projected !== candidate, "private ref was rewound after acknowledgement");
        // A repeated body does not identify its publication. The on-disk revision
        // must still be the prepared edit's parent before we move the ref.
        const parent = chain.get(current)!;
        await this.files(parent, current, parent.snapshot, "verify");
      } else requireThat(current === candidate, "private ref changed outside the publisher");
      return { candidate, previous: current };
    }
  }
  private async resumePublication(tx: postgres.TransactionSql, baseline: string | null, projected: string | null) {
    const prepared = await this.preparedPublication(tx, baseline, projected);
    if (!prepared) return;
    const { candidate, previous } = prepared;
    if (previous !== candidate) await git(this.repo, ["update-ref", "--no-deref", this.privateRef, candidate, previous]);
    await this.settlePublication(candidate);
  }
  private context(state: State, revision: string, previous: Snapshot | null): FileContext {
    return { repository: this.opts.repository, prefix: this.mode!.prefix, revision, previous: previous ? structuredClone(previous) : null,
      parentRevision: state.parent, snapshot: structuredClone(state.snapshot), sessions: structuredClone(state.sessions ?? []),
      changed: state.snapshot.pages.filter(p => !previous?.pages.some(q => q.slug === p.slug && q.body === p.body)).map(p => p.slug) };
  }
  private async files(state: State, revision: string, previous: Snapshot | null, mode: "install" | "verify" | "rebuild" = "install") {
    if (!this.mode) return;
    const context = this.context(state, revision, previous);
    if (mode !== "verify") {
      if (mode === "rebuild") context.rebuild = true;
      await this.mode!.files.install(context);
      await this.opts.boundary?.("after-files");
    }
    await this.mode!.files.verify(this.context(state, revision, previous));
  }
  private async guards(tx: postgres.TransactionSql, observing = false) {
    if (this.opts.topic) {
      const [trial] = await tx`SELECT to_regnamespace('lor_topic_trial') AS present`;
      requireThat(!trial?.present, "trial control cannot coexist with installed ownership");
    }
    if (this.mode) {
      const rows = await readWriterControls(tx, this.schema);
      const c = rows[0];
      requireThat(rows.length === 1 && c && (this.opts.topic ? [2, 3, 4].includes(c.format) : c?.format === 1) && c.marker === this.markerId && c.prefix === this.mode.prefix &&
        (!this.opts.topic || c.database_identity === this.databaseIdentity), "guard format or installation differs");
      if (this.opts.topic) await this.topicEvidence(tx);
      // A reversed installation keeps its history for backup even after the
      // operator removes its guards. Reads through the writer still refuse.
      if (observing && this.opts.topic && c.active === false) return;
    }
    requireThat(await guardsEnabled(tx, !!this.opts.dated, !!this.opts.topic), "publisher guards are missing or altered");
  }
  /** Check a reference returned by an operational write without repairing a
   * pending publication, borrowing another pool slot or closing the caller's pool. */
  static async verifySubjectProjection(db: postgres.Sql, tx: postgres.TransactionSql, opts: CoreOptions) {
    requireThat(opts.topic && !opts.topic.restore, "an installed topic projection is required");
    const writer = await PageWriter.connect(opts, db);
    try {
      const current = await writer.inspectTopic(tx, "inventory");
      requireThat(current.active && current.revision === current.projected, "publication pending");
    } finally { await writer.directory.close(); }
  }
  private static async connect(opts: CoreOptions, borrowed?: postgres.Sql): Promise<PageWriter> {
    if (!(opts.dated || opts.topic) || (opts.dated ?? opts.topic)?.files?.kind === "disposable") requireThat(process.env.LOR_ENV_FILE === "/dev/null" && process.env.LOR_NO_JOBS === "1", "the trial requires LOR_ENV_FILE=/dev/null and LOR_NO_JOBS=1");
    const target = localDatabase(opts.databaseUrl);
    if (opts.topic?.testSubjects) requireThat(target.database.endsWith("_test") &&
      process.env.LOR_ENV_FILE === "/dev/null" && process.env.LOR_NO_JOBS === "1",
      "subject admission requires an isolated test installation");
    requireThat(opts.dated || opts.topic || target.database.endsWith("_test"), "a dedicated local *_test database is required");
    requireThat(process.platform === "linux", "the rehearsal requires Linux directory anchoring");
    requireThat(path.isAbsolute(opts.repository) && path.normalize(opts.repository) === opts.repository &&
      await realpath(opts.repository) === opts.repository, "an explicit canonical trial repository is required");
    const directory = await open(path.join(opts.repository, ".git"), constants.O_DIRECTORY | constants.O_NOFOLLOW);
    let db: postgres.Sql | undefined;
    try {
      const mode = opts.dated ?? opts.topic;
      requireThat(!(opts.dated && opts.topic), "select one publisher group");
      if (!mode) requireThat(await readFile(path.join(opts.repository, ".git/lor-topic-rehearsal"), "utf8") === MARKER, "foreign trial repository");
      else {
        requireThat(/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(mode.prefix), "an explicit clean relative prefix is required");
        requireThat(mode!.files && ["vault", "disposable"].includes(mode!.files.kind), "a file adapter is required");
        requireThat(!opts.topic || mode!.files.kind === "vault", "installed topics require the vault adapter");
        requireThat(mode!.files.kind !== "disposable" || target.database.endsWith("_test"), "disposable adapters require a test database");
      }
      db = borrowed ?? postgres({ ...target, username: userInfo().username, password: () => "", ssl: false, max: 1,
        prepare: false, fetch_types: false, connect_timeout: 5, onnotice: () => {},
        connection: { application_name: "lor-topic-trial", search_path: "public", timezone: "UTC" } });
      if (!borrowed) await db.begin((tx) => checkConnection(tx, target));
      const writer = new PageWriter(db, opts, directory, await directory.stat({ bigint: true }));
      if (mode) { const marker = await writer.marker(); writer.markerId = marker.id; writer.historyDatabase = marker.originDatabase; }
      return writer;
    } catch (err) { if (!borrowed) await db?.end(); await directory.close(); throw err; }
  }
  private async lock<T>(fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    return await this.db.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(190027, ${this.opts.dated ? 2 : 1})`;
      await this.location().catch(unavailable);
      return fn(tx);
    }) as T;
  }
  /** Connect without repair so a serving/backup coordinator can acquire both locks first. */
  static async connectForCoordinator(opts: CoreOptions): Promise<PageWriter> {
    requireThat(opts.dated || opts.topic, "installed publisher required");
    return this.connect(opts).catch(unavailable);
  }
  /** Prove the approved prefix and its only possible pending suffix.
   * Reads of unrelated pages must never advance this publication. */
  async checkPendingForServing(tx: postgres.TransactionSql) {
    const proof = await this.topicEvidence(tx);
    requireThat(proof.pending && proof.control.active && proof.control.projected === proof.pending.parent &&
      proof.control.baseline, "expected an active reservation");
    const chain = await this.chain(proof.pending.parent, proof.control.baseline);
    await this.checkAdmissionHistory(tx, chain);
    await this.admissionCandidate(proof.pending, chain.get(proof.pending.parent)!);
  }
  /** Read-only membership proof when the SQL inventory cannot be trusted.
   * A prepared child counts as a claim. Never settle it from this path. */
  async topicHistoryScope(tx: postgres.TransactionSql) {
    requireThat(this.opts.topic, "installed topics required");
    await checkConnection(tx, localDatabase(this.opts.databaseUrl));
    await this.location();
    const marker = await this.marker(), current = await this.verifyRef(), head = marker.heads.at(-1);
    requireThat(marker.baseline && head && current && marker.heads.includes(current), "unverified publisher head");
    const chain = await this.chain(head, marker.baseline);
    const latest = chain.get(head)!;
    requireThat(marker.heads.length === 1 || latest.parent === marker.heads[0], "unrelated prepared edit");
    const initial = chain.get(marker.baseline)!.snapshot;
    requireThat(initial.pages.every(p => validTopicSlug(p.slug)), "expected original topics");
    return { marker, members: members(latest.snapshot), pin: fingerprint(initial), revisions: new Set(chain.keys()),
      textOnly: marker.heads.length === 1 && [...chain.values()].every(state => state.admission?.kind !== "lor-subject-admission-1"),
      original: marker.heads.length === 1 && [...chain.values()].every(state => !state.admission) };
  }
  /** Trusted coordinator hook; caller acquires ALL selected locks before calling either group. */
  async prepareRead(tx: postgres.TransactionSql): Promise<string[]> {
    await tx`SELECT pg_advisory_xact_lock(190027, ${this.opts.dated ? 2 : 1})`;
    await checkConnection(tx, localDatabase(this.opts.databaseUrl)).catch(unavailable);
    await this.location().catch(unavailable);
    const { state } = await this.reconcile(tx).catch(unavailable);
    await tx`SELECT set_config(${this.schema + '.writing'}, '', true)`;
    return state.snapshot.pages.map(page => page.slug);
  }
  /** Disposable coordinator only. Connect without independently repairing either group. */
  static async mixedTrial(db: postgres.Sql, topicOptions: TrialOptions, datedOptions: CoreOptions) {
    const target = localDatabase(topicOptions.databaseUrl), datedTarget = localDatabase(datedOptions.databaseUrl);
    requireThat(process.env.LOR_ENV_FILE === "/dev/null" && process.env.LOR_NO_JOBS === "1" &&
      target.database.endsWith("_test") && datedOptions.dated &&
      datedTarget.database === target.database && datedTarget.port === target.port &&
      await realpath(datedTarget.host) === await realpath(target.host), "mixed trial requires the same explicit local test database and server");
    requireThat(topicOptions.repository !== datedOptions.repository, "mixed trial requires distinct publishers");
    const topic = await this.connect({ ...topicOptions, boundary: async (point, tx) => {
      if (point !== "after-files" && point !== "after-journal" && point !== "after-control" && point !== "before-control-commit" && point !== "before-reservation" && point !== "after-reservation") await topicOptions.boundary?.(point, tx);
    } }).catch(unavailable);
    let dated: PageWriter;
    try { dated = await this.connect(datedOptions).catch(unavailable); }
    catch (err) { await topic.close(); throw err; }
    let closed = false;
    const close = async () => { if (closed) return; closed = true; await topic.close(); await dated.close(); };
    const requireOpen = () => requireThat(!closed, "mixed trial is closed");
    type Groups = { topics: boolean; dated: boolean };
    const prepareRead = async (tx: postgres.TransactionSql, groups: Groups) => {
      // A backup can hold the dated lock while it waits for a page table lock.
      // Acquire ALL selected locks before touching control, membership or pages.
      if (groups.topics) await tx`SELECT pg_advisory_xact_lock(190027, 1)`;
      if (groups.dated) await tx`SELECT pg_advisory_xact_lock(190027, 2)`;
      await checkConnection(tx, target);
      const writers = [...(groups.topics ? [topic] : []), ...(groups.dated ? [dated] : [])];
      for (const writer of writers) await writer.location();
      if (groups.topics && groups.dated) {
        // A stopped trial may have lost its whole schema. Check both sets of
        // guards before querying either membership or repairing either group.
        for (const writer of writers) await writer.guards(tx);
        const topics = await topic.group(tx), dates = await dated.group(tx);
        requireThat(!topics.some(p => dates.some(q => p.id === q.id || p.slug === q.slug)), "publisher membership overlaps");
      }
      for (const writer of writers) {
        await writer.reconcile(tx);
        await tx`SELECT set_config(${writer.schema + '.writing'}, '', true)`;
      }
    };
    const readScoped = async <T>(reader: (tx: postgres.TransactionSql) => Promise<T>, groups: Groups): Promise<T> => {
      requireOpen();
      return await db.begin(async tx => {
        await prepareRead(tx, groups).catch(unavailable);
        // The caller's own exceptions, including SQL errors, keep their contract.
        return reader(tx);
      }) as T;
    };
    try {
      const topicSlugs = Object.freeze(await readScoped(async tx => (await topic.group(tx).catch(unavailable)).map(p => p.slug), { topics: true, dated: true }));
      return { topic, dated, topicSlugs, readScoped, requireOpen, close };
    } catch (err) { await close(); throw err; }
  }
  private async authorize(tx: postgres.TransactionSql) {
    await tx`SELECT set_config(${this.schema + '.writing'}, txid_current()::text, true)`;
  }
  private async topicEvidence(tx: postgres.TransactionSql) {
    const proof = await discoverTopicEvidence(tx);
    if (proof.format === 4) requireThat(proof.control.origin_database === this.historyDatabase,
      "subject history requires the matching publisher");
    requireThat(proof.control.marker === this.markerId && proof.control.repository === this.opts.repository &&
      proof.control.prefix === this.mode!.prefix && proof.control.database_identity === this.databaseIdentity, "topic evidence identifies another installation");
    // Operator paths (resume, cancel and file resolution) also need the same
    // pinned baseline as ordinary reads, even while a reservation is pending.
    if (proof.control.baseline) requireThat((await this.marker()).baseline === proof.control.baseline, "pinned enrollment differs");
    // A queued mutation can have been selected before the first admission.
    // Upgrade the same adapter under the lock, retaining its directory identities.
    if (proof.format >= 3) this.mode!.files.requireAuthoredProtection?.();
    await verifyTopicProtection(this.opts.repository, this.mode!.prefix, [], proof.format >= 3);
    if (proof.control.active) {
      const expected = sortTopicMembers([...proof.settled, ...(proof.pending?.additions.map(({id,slug}) => ({id,slug})) ?? [])]);
      const actual = await tx<Member[]>`SELECT id, slug FROM public.page WHERE id IN ${tx(expected.map(p => p.id))} OR slug IN ${tx(expected.map(p => p.slug))} ORDER BY slug COLLATE "C", id`;
      requireThat(isDeepStrictEqual(actual.map(({id,slug}) => ({id,slug})), expected), "topic page identities differ from evidence");
    }
    return proof;
  }
  private async checkAdmissionHistory(tx: postgres.TransactionSql, chain: Map<string, State>) {
    const proof = await this.topicEvidence(tx);
    const baseline = proof.control.baseline && chain.get(proof.control.baseline);
    requireThat(baseline && fingerprint(baseline.snapshot) === proof.control.enrollment_pin, "original enrollment pin differs");
    if (proof.format === 2) {
      requireThat([...chain.values()].every(s => !s.admission), "legacy history contains an unauthorized admission");
      return;
    }
    const e = proof.evidence!;
    requireThat(isDeepStrictEqual(members(baseline.snapshot), e.initial), "original enrollment evidence differs");
    const actual = [...chain].reverse().filter(([,s]) => s.admission).map(([child,s]) => ({ approval: s.admission!, child }));
    const expected = e.records.filter(r => r.child);
    requireThat(e.records.every(r => chain.has(r.approval.parent) &&
      isDeepStrictEqual(members(chain.get(r.approval.parent)!.snapshot),r.approval.priorMembers)),"approval parent evidence differs from history");
    requireThat(isDeepStrictEqual(actual, expected), "Git admissions differ from independent SQL authority");
  }
  private async textGroup(tx: postgres.TransactionSql, group: Member[]) {
    // Never compare an old Git projection with independently edited post-reversal rows.
    const proof = this.opts.topic && await this.topicEvidence(tx);
    const snapshot = await readGroup(tx, group);
    if (!proof || proof.format !== 4) return snapshot;
    requireThat(proof.control.active, "subject history was handed back to SQL");
    return subjectTextSnapshot(snapshot, proof.links);
  }
  private async admissionPlan(tx: postgres.TransactionSql, selection: AdmissionSelection[] | SubjectSelection[],
    operationId: string) {
    requireThat(this.opts.topic, "installed topic admission required");
    const linked = selection[0]?.purpose === "subject-note" ? validateSubjectSelection(selection) : null;
    if (linked) requireThat(this.opts.topic.testSubjects, "subject admission requires the isolated operator");
    else validateSelection(selection);
    WriterOperation.parse(operationId);
    await this.adoptionJournal(tx);
    const c = await this.control(tx), head = await this.ref(), marker = await this.marker();
    requireThat(c.baseline && c.projected === head && isDeepStrictEqual(marker.heads,[head]), "finish ordinary publication before inspection");
    const { state } = await this.checkedProjection(tx,head,c.baseline,c.projected);
    await this.files(state,head,state.snapshot,"verify");
    const priorMembers = members(state.snapshot);
    requireThat(!selection.some(p => priorMembers.some(q => p.id === q.id || p.slug === q.slug)), "selection already belongs to installed history");
    const proof = await this.topicEvidence(tx);
    requireThat(!proof.evidence?.records.some(r => r.approval.operationId === operationId), "admission operation ID was already used");
    const snapshot = await readGroup(tx,selection);
    requireThat(isDeepStrictEqual(members(snapshot), selection.map(({id,slug}) => ({id,slug}))) &&
      snapshot.pages.every(p => (linked || !p.entity_id && !p.intent_id) && !p.in_digest), "selected identity, binding or digest changed");
    await verifyTopicProtection(this.opts.repository,this.mode!.prefix,selection.map(p => p.slug),true);
    for (const p of selection) {
      try { await lstat(path.join(this.opts.repository,topicPath(this.mode!.prefix,p.slug))); requireThat(false,"admission destination is occupied"); }
      catch(e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
    }
    const common = { installation: this.markerId!, operationId, parent: head, prefix: this.mode!.prefix, snapshot,
      additionDigest: admissionDigest(snapshot), priorMembers, priorInventoryDigest: admissionDigest(priorMembers),
      destinations: selection.map(p => ({ slug: p.slug, path: topicPath(this.mode!.prefix, p.slug), state: "absent" as const })) };
    return linked ? makeSubjectAdmission({ ...common, kind: "lor-subject-admission-1", additions: linked,
      originDatabase: this.historyDatabase!, subjectRevision: proof.evidence?.format === 2 ? proof.evidence.transitions.length : 0 })
      : makeAdmission({ ...common, kind: "lor-note-admission-1", additions: validateSelection(selection) });
  }
  static async inspectSubjectAdmission(opts: CoreOptions, selection: SubjectSelection[], operationId: string) {
    const writer = await this.connect(opts).catch(unavailable);
    try { return await writer.lock(async tx => {
      await tx`SELECT pg_advisory_xact_lock(190027,2)`;
      const selected = validateSubjectSelection(selection);
      await checkReviewedSubjects(tx, selected);
      await tx`LOCK TABLE public.page, public.page_version IN EXCLUSIVE MODE`;
      return SubjectAdmission.parse(await writer.admissionPlan(tx, selected, operationId));
    }); } finally { await writer.close(); }
  }
  static async inspectAdmission(opts: CoreOptions, selection: AdmissionSelection[], operationId: string) {
    const writer = await this.connect(opts).catch(unavailable);
    try { return await writer.lock(async tx => { await tx`SELECT pg_advisory_xact_lock(190027,2)`; validateSelection(selection); return TopicAdmission.parse(await writer.admissionPlan(tx,selection,operationId)); }); }
    finally { await writer.close(); }
  }
  static async approveAdmission(opts: CoreOptions, approval: PublisherAdmission, confirmation: string) {
    requireThat(approval.kind === "lor-subject-admission-1" ? opts.topic?.testSubjects &&
      confirmation === SUBJECT_CONFIRMATION : confirmation === ADMISSION_CONFIRMATION, "explicit admission confirmation required");
    const writer = await this.connect(opts).catch(unavailable);
    try {
      const { validateAdmission } = await import("./topic-admission.js"); approval = validateAdmission(approval);
      await writer.lock(async tx => {
        await tx`SELECT pg_advisory_xact_lock(190027,2)`;
        // Retry is read-only, even after a rename, merge, or deletion.
        const proof = await writer.topicEvidence(tx);
        const prior = proof.evidence?.records.find(r => r.approval.operationId === approval.operationId);
        if (prior || proof.pending) {
          requireThat(isDeepStrictEqual(prior?.approval ?? proof.pending,approval) && (!prior || prior.child), "changed or cancelled admission retry"); return;
        }
        if (approval.kind === "lor-subject-admission-1") await checkReviewedSubjects(tx, approval.additions);
        await tx`LOCK TABLE public.page, public.page_version IN EXCLUSIVE MODE`;
        const [old] = await tx`SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname = current_database()
          AND pid <> pg_backend_pid() AND backend_type = 'client backend' AND xact_start IS NOT NULL) AS present`;
        requireThat(!old?.present,"drain all older transactions before reserving admission; keep clients stopped through completion");
        const plan = await writer.admissionPlan(tx,approval.additions,approval.operationId);
        requireThat(isDeepStrictEqual(plan,approval), "admission review changed; inspect again");
        const [c] = await readWriterControls(tx, "lor_topic_writer");
        const evidence = reserveAdmission(proof.evidence ?? {format:1,installation:writer.markerId!,baseline:c!.baseline,
          enrollmentPin:c!.enrollment_pin,initial:proof.settled,settled:proof.settled,records:[],pending:null}, approval);
        await writer.opts.boundary?.("before-reservation",tx);
        await saveAdmission(tx, evidence, proof.format);
        await writer.register(tx,approval.additions);
        await writer.guards(tx);
      });
      await opts.boundary?.("after-reservation");
    } finally { await writer.close(); }
    return this.resumeAdmission(opts,approval);
  }
  static async admissionStatus(opts: CoreOptions) {
    const writer = await this.connect(opts).catch(unavailable);
    try { return await writer.lock(async tx => {
      await writer.guards(tx,true);
      const proof = await writer.topicEvidence(tx), marker = await writer.marker(), revision = await writer.verifyRef();
      if (proof.format === 4) {
        if (proof.pending) await writer.checkPendingForServing(tx);
        else await writer.checkInventoryForServing(tx);
      }
      return {installation:writer.markerId!,format:proof.format,baseline:proof.control.baseline,projected:proof.control.projected,
        revision,heads:marker.heads,evidence:proof.evidence ?? null};
    }); } finally { await writer.close(); }
  }
  /** Inspect the pending suffix without settling its marker or moving its ref. */
  private async admissionCandidate(approval: PublisherAdmission, parent: State) {
    const marker = await this.marker(), ref = await this.verifyRef();
    if (isDeepStrictEqual(marker.heads, [approval.parent]) && ref === approval.parent) return null;
    const candidate = marker.heads.at(-1);
    const prepared = isDeepStrictEqual(marker.heads, [approval.parent, candidate]);
    requireThat(candidate && candidate !== approval.parent && (prepared || isDeepStrictEqual(marker.heads, [candidate])) &&
      (ref === candidate || (prepared && ref === approval.parent)), "admission publication candidates differ");
    const state = await this.load(candidate);
    validateTopicTransition(parent, state, this.markerId!, verifyTopicHistory);
    requireThat(state.parent === approval.parent && isDeepStrictEqual(state.admission, approval), "prepared admission differs from reservation");
    return { revision: candidate, published: ref === candidate };
  }
  static async admissionFiles<T>(opts: CoreOptions, approval: PublisherAdmission, fn: () => Promise<T>): Promise<T> {
    requireThat(approval.kind !== "lor-subject-admission-1" || opts.topic?.testSubjects,
      "subject admission requires the isolated operator");
    const writer = await this.connect(opts).catch(unavailable);
    try { return await writer.lock(async tx => {
      await writer.guards(tx);
      const proof = await writer.topicEvidence(tx);
      requireThat(proof.pending && isDeepStrictEqual(proof.pending,approval),"file recovery requires the exact pending approval");
      const candidate = await writer.admissionCandidate(approval, await writer.load(approval.parent));
      requireThat(candidate?.published, "publish the reserved candidate before file recovery");
      requireThat(isDeepStrictEqual(await readGroup(tx,approval.additions),approval.snapshot),"reserved SQL changed");
      return fn();
    }); } finally { await writer.close(); }
  }
  static async cancelAdmission(opts: CoreOptions, approval: PublisherAdmission) {
    requireThat(approval.kind !== "lor-subject-admission-1" || opts.topic?.testSubjects,
      "subject admission requires the isolated operator");
    const writer = await this.connect(opts).catch(unavailable);
    try { await writer.lock(async tx => {
      await writer.guards(tx);
      const proof = await writer.topicEvidence(tx), e = proof.evidence;
      requireThat(e?.pending && isDeepStrictEqual(e.pending,approval), "no matching pending admission");
      const marker = await writer.marker(), ref = await writer.verifyRef();
      requireThat(ref === approval.parent && proof.control.projected === ref && isDeepStrictEqual(marker.heads,[ref]), "publication started; only exact resume is safe");
      const chain = await writer.chain(ref!,e.baseline), state = chain.get(ref!)!;
      await writer.checkAdmissionHistory(tx,chain);
      await writer.files(state,ref!,state.snapshot,"verify");
      requireThat(isDeepStrictEqual(await readGroup(tx,approval.additions),approval.snapshot), "reserved SQL changed");
      for (const p of approval.additions) await tx`DELETE FROM lor_topic_writer.member WHERE id = ${p.id} AND slug = ${p.slug}`;
      finishAdmission(e, null);
      await saveAdmission(tx, e, proof.format);
      await writer.topicEvidence(tx);
    }); } finally { await writer.close(); }
  }
  static async resumeAdmission(opts: CoreOptions, approval: PublisherAdmission) {
    requireThat(approval.kind !== "lor-subject-admission-1" || opts.topic?.testSubjects,
      "subject admission requires the isolated operator");
    const writer = await this.connect(opts).catch(unavailable);
    try {
      const result = await writer.lock(async tx => {
        await writer.guards(tx);
        const proof = await writer.topicEvidence(tx), e = proof.evidence;
        requireThat(e, "admission was never reserved");
        const prior = e.records.find(r => r.approval.operationId === approval.operationId);
        if (prior) {
          requireThat(prior.child && isDeepStrictEqual(prior.approval, approval), "changed or cancelled admission retry");
          // Prove the entire history without settling a later admission or
          // ordinary edit. At the journal boundary the ref is still its parent.
          if (e.pending) await writer.checkPendingForServing(tx);
          else await writer.checkInventoryForServing(tx);
          return { operationId: approval.operationId, revision: prior.child,
            members: sortTopicMembers([...prior.approval.priorMembers, ...members(prior.approval.snapshot)]) };
        }
        requireThat(e.pending && isDeepStrictEqual(e.pending,approval) && proof.control.active && proof.control.projected === approval.parent,
          "pending reservation differs from exact approval");
        requireThat(isDeepStrictEqual(await readGroup(tx,approval.additions),approval.snapshot), "reserved SQL diverged; preserve and investigate");
        const chain = await writer.chain(approval.parent,e.baseline), parent = chain.get(approval.parent)!;
        await writer.checkAdmissionHistory(tx,chain);
        requireThat(isDeepStrictEqual(await writer.textGroup(tx,e.settled),parent.snapshot), "settled SQL diverged");
        const addition = admissionText(approval);
        const next: State = { snapshot: validateSnapshot({pages:[...parent.snapshot.pages,...addition.pages],versions:[...parent.snapshot.versions,...addition.versions]}),
          parent:approval.parent, receipts:parent.receipts, sessions:parent.sessions ?? [], admission:approval };
        const candidate = await writer.admissionCandidate(approval, parent);
        let revision: string;
        if (!candidate) {
          // This is the sole method permitted to prepare an admission candidate.
          await writer.files(parent, approval.parent, parent.snapshot, "verify");
          revision = await writer.publish(next, approval.parent);
        } else {
          revision = candidate.revision;
          if (!candidate.published) {
            await writer.files(parent, approval.parent, parent.snapshot, "verify");
            await git(writer.repo, ["update-ref", "--no-deref", writer.privateRef, revision, approval.parent]);
          }
          await writer.settlePublication(revision);
        }
        await writer.files(next,revision,parent.snapshot);
        requireThat(await writer.ref() === revision,"admission ref changed");
        finishAdmission(e, revision);
        await writer.opts.boundary?.("after-projection",tx);
        await tx`UPDATE lor_topic_writer.control SET projected = ${revision}`;
        await saveAdmission(tx, e, proof.format);
        requireThat(isDeepStrictEqual(await writer.textGroup(tx, e.settled), next.snapshot), "published view differs");
        return {operationId:approval.operationId,revision,members:e.settled};
      });
      await opts.boundary?.("after-commit"); return result;
    } finally { await writer.close(); }
  }
  private async control(tx: postgres.TransactionSql) {
    await this.guards(tx).catch(unavailable);
    if (this.opts.topic) requireThat(!(await this.topicEvidence(tx)).pending, "pending admission requires the exact operator resume");
    const [c] = await tx<{ repository: string; baseline: string | null; projected: string | null; active: boolean }[]>`
      SELECT repository, baseline, projected, active FROM ${tx.unsafe(this.schema + ".control")} FOR UPDATE`;
    requireThat(c && c.active && c.repository === this.opts.repository, "trial ownership is inactive or belongs to another repository");
    if (this.opts.dated && c.baseline) requireThat((await this.marker().catch(unavailable)).baseline === c.baseline, "pinned enrollment differs");
    return c;
  }
  private async group(tx: postgres.TransactionSql): Promise<Member[]> {
    const rows = await tx<Member[]>`SELECT id, slug FROM ${tx.unsafe(this.schema + ".member")} ORDER BY slug COLLATE "C"`;
    const group = rows.map(({ id, slug }) => ({ id, slug }));
    if (this.opts.dated) {
      // A restored member table can omit a date created while the guards
      // were absent. Looking up the listed IDs alone cannot detect that.
      const dates = await tx<Member[]>`SELECT id, slug FROM public.page
        WHERE slug LIKE 'days/%' OR slug LIKE 'weeks/%' ORDER BY slug COLLATE "C"`;
      requireThat(isDeepStrictEqual(group, dates.map(({ id, slug }) => ({ id, slug }))),
        "dated membership differs from the complete set of days and weeks");
    }
    return group;
  }
  private async requireNoOwner(tx: postgres.TransactionSql) {
    const [row] = await tx`SELECT to_regnamespace(${this.schema}) IS NULL AS free`;
    requireThat(row?.free, "existing page ownership must be reconciled before enrollment or rebuild");
  }
  private async publish(state: State, previous: string | null, published?: (revision: string) => void): Promise<string> {
    const files = new Map<string, string>();
    const snapshot = this.validate(state.snapshot);
    for (const p of snapshot.pages) files.set((this.opts.topic ? topicPath(this.mode!.prefix, p.slug) : `${this.mode ? this.mode.prefix + "/" : ""}${p.slug}.md`), p.body);
    for (const v of snapshot.versions) {
      const head = snapshot.pages.find((p) => p.id === v.page_id)!.head_version;
      if (head !== v.version) files.set(`.lor/history/${v.page_id}/${v.version}.md`, v.body);
    }
    const manifest = Manifest.parse({ format: this.opts.dated ? "lor-dated-writer-1" : this.opts.topic ? "lor-installed-topic-writer-1" : "lor-topic-writer-1", parent: previous,
      ...(this.mode ? { prefix: this.mode.prefix, ...(this.opts.topic ? { installation: this.markerId, database: this.historyDatabase } : {}), sessions: structuredClone(state.sessions ?? []) } : {}),
      pages: snapshot.pages.map(({ body, ...p }) => p), versions: snapshot.versions.map(({ body, ...v }) => v), receipts: state.receipts, ...(state.admission ? { admission: state.admission } : {}) });
    files.set(".lor/manifest.json", JSON.stringify(manifest, null, 2) + "\n");
    const tree = await this.store.tree(files);
    const revision = (await git(this.repo, ["commit-tree", tree, ...(previous ? ["-p", previous] : [])], "LoR page revision\n")).toString().trim();
    await this.opts.boundary?.("before-ref");
    await this.location().catch(unavailable);
    await this.verifyRef(previous);
    if (this.mode) {
      await this.allowPublication(previous, revision);
      published?.(revision);
      try { await this.opts.boundary?.("after-journal"); }
      catch (err) { published?.(revision); throw err; }
    }
    await this.verifyRef(previous);
    await git(this.repo, ["update-ref", "--no-deref", this.privateRef, revision, previous ?? ZERO]);
    published?.(revision);
    await this.settlePublication(revision);
    await this.opts.boundary?.("after-ref");
    return revision;
  }
  private async load(revision: string): Promise<State> {
    const cached = this.states.get(revision); if (cached) return cached;
    const files = await this.store.files(revision), metadata = files.get(".lor/manifest.json");
    requireThat(metadata, "topic metadata is missing");
    const manifest = Manifest.parse(JSON.parse(metadata));
    requireThat(manifest.format === (this.opts.dated ? "lor-dated-writer-1" : this.opts.topic ? "lor-installed-topic-writer-1" : "lor-topic-writer-1") &&
      manifest.prefix === this.mode?.prefix && (this.mode || !manifest.sessions) &&
      manifest.installation === (this.opts.topic ? this.markerId : undefined) && manifest.database === (this.opts.topic ? this.historyDatabase : undefined), "writer format or prefix differs");
    const expected = new Set([".lor/manifest.json"]);
    const pages: Snapshot["pages"] = [];
    for (const p of manifest.pages) {
      // Validate the path before asking Git for a blob. Never read working files.
      this.validate({ pages: [{ ...p, body: "" }], versions: [{ page_id: p.id, version: p.head_version,
        title: p.title, body: "", via: "seed", source_ref: null, note: null, created_at: p.updated_at }] });
      const name = (this.opts.topic ? topicPath(this.mode!.prefix, p.slug) : `${this.mode ? this.mode.prefix + "/" : ""}${p.slug}.md`), file = files.get(name);
      requireThat(file !== undefined, "topic body is missing"); expected.add(name);
      pages.push({ ...p, body: file });
    }
    const versions = [];
    for (const v of manifest.versions) {
      const p = pages.find((p) => p.id === v.page_id);
      requireThat(p, "orphan topic history");
      let body = p.body;
      if (v.version !== p.head_version) {
        const name = `.lor/history/${v.page_id}/${v.version}.md`, file = files.get(name);
        requireThat(file !== undefined, "topic history body is missing"); expected.add(name); body = file;
      }
      versions.push({ ...v, body });
    }
    requireThat(files.size === expected.size && [...files.keys()].every((p) => expected.has(p)), "unexpected topic paths");
    const snapshot = this.validate({ pages, versions });
    const ids = new Set<string>();
    for (const receipt of manifest.receipts) {
      if (!this.mode) Request.parse(receipt.request);
      const p = pages.find((p) => p.id === receipt.page_id);
      requireThat(!ids.has(receipt.id) && p && receipt.request.slug === p.slug && receipt.version <= p.head_version, "invalid topic receipt");
      ids.add(receipt.id);
    }
    const parents = (await git(this.repo, ["rev-list", "--parents", "-n", "1", revision])).toString().trim().split(" ");
    requireThat(isDeepStrictEqual(parents, [revision, ...(manifest.parent ? [manifest.parent] : [])]), "unexpected topic ancestry");
    const sessions = manifest.sessions ?? [];
    requireThat(new Set(sessions.map(s => s.slug)).size === sessions.length && new Set(sessions.map(s => s.id)).size === sessions.length &&
      sessions.every(s => pages.some(p => p.slug === s.slug && p.head_version === s.version)), "invalid file sessions");
    requireThat(!manifest.admission || this.opts.topic && manifest.parent, "admission only belongs to an installed direct child");
    const state = { snapshot, receipts: manifest.receipts, parent: manifest.parent, ...(manifest.admission ? { admission: manifest.admission } : {}), ...(this.mode ? { sessions } : {}) };
    this.states.set(revision, state); return state;
  }
  private async chain(head: string, baseline: string): Promise<Map<string, State>> {
    const chain = new Map<string, State>();
    let next: string | null = head;
    while (next) {
      requireThat(!chain.has(next), "cyclic topic ancestry");
      const state: State = await this.load(next).catch(unavailable); chain.set(next, state);
      if (next === baseline) {
        requireThat(state.parent === null && state.receipts.length === 0, "invalid enrollment snapshot");
        const ordered = [...chain.values()].reverse();
        for (let i = 1; i < ordered.length; i++) {
          const before = ordered[i - 1]!, after = ordered[i]!;
          if (this.opts.topic) { validateTopicTransition(before, after, this.markerId!, verifyTopicHistory); continue; }
          requireThat((this.opts.dated ? members(before.snapshot).every(p => after.snapshot.pages.some(q => q.id === p.id && q.slug === p.slug)) : isDeepStrictEqual(members(before.snapshot), members(after.snapshot))) &&
            isDeepStrictEqual(after.receipts.slice(0, before.receipts.length), before.receipts), "topic membership or receipts changed");
        }
        return chain;
      }
      next = state.parent;
    }
    throw new Refused("topic-writer-unavailable", "topic ref is not descended from the pinned snapshot");
  }
  private async project(tx: postgres.TransactionSql, snapshot: Snapshot, previous: Snapshot | "rebuild") {
    // Only an empty Git-only rebuild starts without page rows. It has
    // already rejected any subject child and verifies the rows it inserts.
    const subjectPages = this.opts.topic && previous !== "rebuild" ? (await this.topicEvidence(tx)).links : new Map();
    await this.authorize(tx);
    const changed = snapshot.pages.filter(p => previous === "rebuild" || !isDeepStrictEqual(p, previous.pages.find(q => q.id === p.id)) ||
      !isDeepStrictEqual(snapshot.versions.filter(v => v.page_id === p.id), previous.versions.filter(v => v.page_id === p.id)));
    for (const p of changed) {
      await tx`DELETE FROM public.page_version WHERE page_id = ${p.id}`;
      if (subjectPages.has(p.id)) {
        const rows = await tx`UPDATE public.page SET title = ${p.title}, body = ${p.body},
          head_version = ${p.head_version}, updated_at = ${tx.typed(p.updated_at, 25)}::timestamptz
          WHERE id = ${p.id} AND slug = ${p.slug} RETURNING id`;
        requireThat(rows.length === 1, "cannot recreate a missing subject page");
        continue;
      }
      await tx`INSERT INTO public.page (id, slug, title, entity_id, intent_id, head_version, body, in_digest, created_at, updated_at)
        VALUES (${p.id}, ${p.slug}, ${p.title}, ${p.entity_id}, ${p.intent_id}, ${p.head_version}, ${p.body}, ${p.in_digest},
          ${tx.typed(p.created_at, 25)}::timestamptz, ${tx.typed(p.updated_at, 25)}::timestamptz)
        ON CONFLICT (id) DO UPDATE SET title = excluded.title, body = excluded.body, head_version = excluded.head_version,
          updated_at = excluded.updated_at`;
    }
    for (const v of snapshot.versions.filter(v => changed.some(p => p.id === v.page_id))) {
      await tx`INSERT INTO public.page_version (page_id, version, title, body, via, source_ref, note, created_at)
        VALUES (${v.page_id}, ${v.version}, ${v.title}, ${v.body}, ${v.via}, ${v.source_ref}, ${v.note}, ${tx.typed(v.created_at, 25)}::timestamptz)`;
    }
  }
  private async checkedProjection(tx: postgres.TransactionSql, head: string, baseline: string, projected: string) {
    const chain = await this.chain(head, baseline), prior = chain.get(projected), state = chain.get(head)!;
    if (this.opts.topic) await this.checkAdmissionHistory(tx,chain);
    requireThat(prior, "projected revision is not in topic ancestry");
    const group = await this.group(tx);
    requireThat(isDeepStrictEqual(members(prior.snapshot), group), "topic membership differs from ownership");
    const current = await this.textGroup(tx, group);
    requireThat(isDeepStrictEqual(current, prior.snapshot), "topic view diverged from its recorded projection");
    // Each publication starts with its parent installed on disk. SQL may still be
    // several revisions behind after repeated interruptions on the same handle.
    const fileBase = head === projected ? state : state.parent && chain.get(state.parent);
    requireThat(fileBase, "published file base is outside the recorded history");
    return { state, prior, fileBase };
  }
  private async reconcile(tx: postgres.TransactionSql): Promise<{ state: State; head: string }> {
    const c = await this.control(tx);
    await this.resumePublication(tx, c.baseline, c.projected).catch(unavailable);
    const head = await this.ref();
    requireThat(c.baseline && c.projected, "unfinished enrollment: reopen to finish it");
    const { state, prior, fileBase } = await this.checkedProjection(tx, head, c.baseline, c.projected);
    await this.files(state, head, fileBase.snapshot, head !== c.projected ? "install" : "verify");
    if (head !== c.projected) {
      await this.project(tx, state.snapshot, prior.snapshot);
      await this.register(tx, members(state.snapshot));
      await this.opts.boundary?.("after-projection", tx);
      requireThat(isDeepStrictEqual(await this.textGroup(tx, members(state.snapshot)), state.snapshot), "topic projection differs");
      await tx`UPDATE ${tx.unsafe(this.schema + ".control")} SET projected = ${head}`;
    }
    requireThat(await this.ref() === head, "topic ref raced reconciliation");
    return { state, head };
  }
  private async register(tx: postgres.TransactionSql, group: Member[]) {
    for (const p of group) await tx`INSERT INTO ${tx.unsafe(this.schema + ".member")} (id, slug)
      VALUES (${p.id}, ${p.slug}) ON CONFLICT (id) DO NOTHING`;
  }
  private async adoptionJournal(tx: postgres.TransactionSql) {
    if (!this.opts.topic) return;
    const [trace] = await tx`SELECT to_regnamespace('lor_topic_trial') AS trial`;
    requireThat(!trace?.trial, "trial schema cannot be an installation");
    try { await lstat(`${this.repo}/lor-topic-rehearsal`); requireThat(false, "trial repository cannot be an installation"); }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
    const rows = await readWriterControls(tx, "lor_dated_writer");
    const c = rows[0], prefix = this.opts.topic.prefix;
    requireThat(rows.length === 1 && c?.active && c.repository === this.opts.repository && c.prefix !== prefix &&
      !c.prefix.startsWith(prefix + "/") && !prefix.startsWith(c.prefix + "/"), "active same-checkout journal and disjoint prefixes required");
    const { createDatedFiles } = await import("./dated-files.js");
    const journal = await PageWriter.connect({ databaseUrl: this.opts.databaseUrl, repository: c.repository,
      dated: { prefix: c.prefix, files: createDatedFiles({ repository: c.repository, prefix: c.prefix }) } });
    try {
      requireThat(journal.identity.dev === this.identity.dev && journal.identity.ino === this.identity.ino, "journal Git identity differs");
      // Only the journal operator can finish a pending publication. Even a failed
      // topic inspection must leave its ref, publication marker and worktree untouched.
      const { baseline, projected } = await journal.control(tx);
      const marker = await journal.marker(), head = await journal.ref();
      requireThat(baseline && projected === head && marker.heads.length === 1 && marker.heads[0] === head,
        "finish the pending journal publication before adopting topics");
      const { state } = await journal.checkedProjection(tx, head, baseline, projected);
      await journal.files(state, head, state.snapshot, "verify");
      await journal.verifyRef(head);
    } finally { await journal.close(); }
  }
  private async preflight(tx: postgres.TransactionSql) {
    await this.requireNoOwner(tx);
    await this.adoptionJournal(tx);
    const candidates = this.opts.dated
      ? await tx<Member[]>`SELECT id, slug FROM public.page WHERE slug LIKE 'days/%' OR slug LIKE 'weeks/%'`
      : await tx<Member[]>`SELECT id, slug FROM public.page WHERE slug LIKE 'topics/%' AND NOT in_digest AND entity_id IS NULL AND intent_id IS NULL`;
    const snapshot = this.validate(await readGroup(tx, candidates)), group = members(snapshot);
    if (this.mode) {
      const marker = await this.marker().catch(unavailable);
      requireThat(marker.baseline === null && marker.heads.length === 0 && await this.verifyRef() === null, "dated vault already enrolled");
      await this.cleanDestinations(snapshot);
    } else requireThat((await git(this.repo, ["for-each-ref", "--format=%(refname)", "refs/lor/"])).length === 0, "trial already has a private ref");
    const pin = fingerprint({ database: localDatabase(this.opts.databaseUrl), repository: this.opts.repository,
      prefix: this.mode?.prefix, marker: this.markerId, snapshot });
    return { snapshot, group, pin };
  }
  /** Read-only preflight. Call again immediately before activation; activation rechecks the pin. */
  static async inspect(opts: CoreOptions) {
    const writer = await this.connect(opts).catch(unavailable);
    try {
      return await writer.db.begin(async tx => {
        if (opts.topic) { await tx`SELECT pg_advisory_xact_lock(190027, 1)`; await tx`SELECT pg_advisory_xact_lock(190027, 2)`; }
        const result = await writer.preflight(tx);
        if (writer.mode) await writer.mode.files.preflight(writer.context({ snapshot: result.snapshot, parent: null, receipts: [], sessions: [] }, "", null));
        return { members: result.group, pin: result.pin, snapshot: result.snapshot };
      });
    } catch (err) { unavailable(err); } finally { await writer.close(); }
  }
  private async cleanDestinations(snapshot: Snapshot) {
    // Initial adoption accepts absent destinations or exact ordinary files. Other vault files,
    // index entries and refs are irrelevant. Refuse symlinks at every existing component.
    for (const p of snapshot.pages) {
      const pieces = (this.opts.topic ? topicPath(this.mode!.prefix,p.slug) : `${this.mode!.prefix}/${p.slug}.md`).split("/");
      let name = this.opts.repository;
      for (let i = 0; i < pieces.length; i++) {
        name = path.join(name, pieces[i]!);
        let stat;
        try { stat = await lstat(name); } catch (err) { if ((err as NodeJS.ErrnoException).code === "ENOENT") break; throw err; }
        const last = i === pieces.length - 1;
        requireThat(last ? stat.isFile() : stat.isDirectory(), "selected destination is not an ordinary file or directory");
        if (last) { requireThat(stat.nlink === 1, "ordinary single-link destination required");
          requireThat(await readFile(name, "utf8") === p.body, "selected destination contains a draft"); }
      }
    }
  }
  static async enroll(opts: CoreOptions, expected: Member[]): Promise<PageWriter> {
    const writer = await this.connect(opts).catch(unavailable);
    try {
      await writer.lock(async (tx) => {
        if (opts.topic) await tx`SELECT pg_advisory_xact_lock(190027, 2)`;
        await tx`LOCK TABLE public.page, public.page_version IN EXCLUSIVE MODE`;
        const { snapshot, group, pin } = await writer.preflight(tx);
        requireThat(isDeepStrictEqual(group, expected), "eligible pages differ from explicit enrollment");
        if (writer.mode) {
          requireThat(writer.mode.confirmation === writer.confirmation && writer.mode.enrollmentPin === pin, "explicit confirmation and unchanged preflight pin are required");
          await writer.mode!.files.preflight(writer.context({ snapshot, receipts: [], parent: null, sessions: [] }, "", null));
        }
        await tx.unsafe(opts.dated ? DATED_GUARDS : opts.topic ? TOPIC_GUARDS : GUARDS);
        if (opts.dated) await tx`INSERT INTO lor_dated_writer.control (repository, prefix, marker) VALUES (${opts.repository}, ${opts.dated.prefix}, ${writer.markerId!})`;
        else if (opts.topic) await tx`INSERT INTO lor_topic_writer.control (repository, prefix, marker, database_identity, enrollment_pin)
          VALUES (${opts.repository}, ${opts.topic.prefix}, ${writer.markerId!}, ${writer.databaseIdentity}, ${fingerprint(snapshot)})`;
        else await tx`INSERT INTO lor_topic_trial.control (repository) VALUES (${opts.repository})`;
        await writer.register(tx, group);
        if (opts.topic) await opts.boundary?.("before-control-commit", tx);
      });
      await opts.boundary?.("after-control");
      await writer.finishEnrollment();
      return writer;
    } catch (err) { await writer.close(); throw err; }
  }
  private async finishEnrollment() {
    await this.lock(async (tx) => {
      const c = await this.control(tx);
      if (c.baseline) { await this.reconcile(tx); return; }
      const snapshot = await readGroup(tx, await this.group(tx));
      if (this.opts.topic) {
        const [p] = await tx`SELECT enrollment_pin FROM lor_topic_writer.control`;
        requireThat(p?.enrollment_pin === fingerprint(snapshot), "unfinished adoption differs from inspected snapshot");
        // A null SQL baseline also occurs after the first files were installed.
        // Reserve the directory identity before Git so replay can distinguish
        // lost private state from the first creation of that state.
        const marker = await this.marker();
        const prepare = !marker.heads.length && marker.baseline === null;
        if (prepare) await this.verifyRef(null);
        requireThat(this.opts.topic.files.enrollmentState, "topic file adapter must reserve private state");
        await this.opts.topic.files.enrollmentState(prepare);
      }
      await this.resumePublication(tx, null, null).catch(unavailable);
      const existing = await this.verifyRef();
      if (existing && this.mode) requireThat((await this.marker().catch(unavailable)).heads.includes(existing), "unexpected enrollment head");
      const revision = existing || await this.publish({ snapshot, receipts: [], parent: null, sessions: [] }, null).catch(unavailable);
      const state = await this.load(revision).catch(unavailable);
      requireThat(state.parent === null && state.receipts.length === 0 && !(state.sessions?.length) && isDeepStrictEqual(state.snapshot, snapshot), "unfinished enrollment differs from snapshot");
      await this.files(state, revision, null);
      requireThat(await this.ref() === revision, "ref raced enrollment");
      await tx`UPDATE ${tx.unsafe(this.schema + ".control")} SET baseline = ${revision}, projected = ${revision}`;
    });
  }
  /** Open and reconcile before any trial client starts. Never serves an unverified view. */
  static async open(opts: CoreOptions): Promise<PageWriter> {
    const writer = await this.connect(opts).catch(unavailable);
    try { await writer.finishEnrollment(); return writer; } catch (err) { await writer.close(); throw err; }
  }
  /** Restore a missing group from pinned Git; unrelated rows may coexist. No existing ownership. */
  static async rebuild(opts: CoreOptions, baseline: string): Promise<PageWriter> {
    oid.parse(baseline);
    const writer = await this.connect(opts).catch(unavailable);
    try {
      await writer.lock(async (tx) => {
        if (opts.topic) await tx`SELECT pg_advisory_xact_lock(190027, 2)`;
        await tx`LOCK TABLE public.page, public.page_version IN EXCLUSIVE MODE`;
        await writer.requireNoOwner(tx);
        await writer.adoptionJournal(tx);
        const head = await writer.ref(), chain = await writer.chain(head, baseline), state = chain.get(head)!;
        requireThat(![...chain.values()].some(s => s.admission?.kind === "lor-subject-admission-1"),
          "subject history needs a matched backup, not a Git-only rebuild");
        const [collision] = await tx`SELECT 1 FROM public.page
          WHERE ${state.snapshot.pages.length ? tx`id IN ${tx(state.snapshot.pages.map(p => p.id))}
             OR slug IN ${tx(state.snapshot.pages.map(p => p.slug))}` : tx`false`}
             OR (${!!opts.dated} AND (slug LIKE 'days/%' OR slug LIKE 'weeks/%')) LIMIT 1`;
        requireThat(!collision, "rebuild collides with an existing page ID or slug");
        if (writer.mode) {
          requireThat(writer.mode.confirmation === writer.confirmation && (await writer.marker()).baseline === baseline, "rebuild needs confirmation and pinned baseline");
          if (opts.topic) {
            if (opts.topic.restore) {
              requireThat(opts.topic.restore.repository !== opts.repository && writer.mode.files.rebind, "rebuild relocation requires a distinct fresh checkout");
              await writer.mode.files.rebind(writer.context(state, head, state.snapshot));
            }
            await writer.files(state, head, state.snapshot, "verify");
          }
          else {
            const parent = state.parent ? chain.get(state.parent) : null;
            requireThat(!state.parent || parent, "journal rebuild parent missing");
            // An empty rebuild target has no control row for the normal resolve-files command.
            // Apply only the inspected approval, after validating this exact vault and history.
            const resolution = opts.dated?.rebuildResolution;
            if (resolution) {
              requireThat(opts.dated?.files.resolve, "journal file resolution is unsupported");
              await opts.dated.files.resolve(resolution.observed, resolution.confirmation, head);
            }
            await writer.files(state, head, parent?.snapshot ?? null, "rebuild");
          }
        }
        if (opts.topic?.restore) {
          const marker = await writer.marker();
          await writer.writeMarker({ ...marker, database: writer.databaseIdentity, repository: opts.repository, gitIdentity: `${writer.identity.dev}:${writer.identity.ino}` });
          delete opts.topic.restore;
        }
        await tx.unsafe(opts.dated ? DATED_GUARDS : opts.topic ? TOPIC_GUARDS : GUARDS);
        if (opts.dated) await tx`INSERT INTO lor_dated_writer.control (repository, prefix, marker, baseline, projected)
          VALUES (${opts.repository}, ${opts.dated.prefix}, ${writer.markerId!}, ${baseline}, ${head})`;
        else if (opts.topic) await tx`INSERT INTO lor_topic_writer.control (repository, prefix, marker, database_identity, enrollment_pin, baseline, projected)
          VALUES (${opts.repository}, ${opts.topic.prefix}, ${writer.markerId!}, ${writer.databaseIdentity}, ${fingerprint(chain.get(baseline)!.snapshot)}, ${baseline}, ${head})`;
        else await tx`INSERT INTO lor_topic_trial.control (repository, baseline, projected) VALUES (${opts.repository}, ${baseline}, ${head})`;
        for (const p of state.snapshot.pages) await tx`INSERT INTO ${tx.unsafe(writer.schema + ".member")} (id, slug) VALUES (${p.id}, ${p.slug})`;
        if (opts.topic) {
          const records = [...chain].reverse().filter(([,s]) => s.admission).map(([child,s]) => ({approval:TopicAdmission.parse(s.admission),child}));
          if (records.length) await saveAdmission(tx,{format:1,installation:writer.markerId!,baseline,
            enrollmentPin:fingerprint(chain.get(baseline)!.snapshot),initial:members(chain.get(baseline)!.snapshot),settled:members(state.snapshot),records,pending:null},2);
        }
        await writer.project(tx, state.snapshot, "rebuild");
        if (opts.topic) await writer.checkAdmissionHistory(tx,chain);
        requireThat(isDeepStrictEqual(await readGroup(tx, members(state.snapshot)), state.snapshot), "rebuilt topic view differs");
        requireThat(await writer.ref() === head, "topic ref raced rebuild");
      });
      return writer;
    } catch (err) { await writer.close(); throw err; }
  }
  /** Operator repair after restoring the versioned control schema. Never runs on open/startup. */
  static async restoreGuards(opts: CoreOptions, confirmation: string): Promise<void> {
    requireThat((opts.dated || opts.topic) && confirmation === (opts.topic ? TOPIC_CONFIRMATION : DATED_CONFIRMATION), "explicit guard restore confirmation is required");
    const writer = await this.connect(opts).catch(unavailable);
    try {
      await writer.lock(async tx => {
        await tx`LOCK TABLE public.page, public.page_version IN EXCLUSIVE MODE`;
        const [c] = await readWriterControls(tx, writer.schema, true);
        requireThat(c && (opts.topic ? [2, 3, 4].includes(c.format) : c?.format === 1) && c.marker === writer.markerId && c.repository === opts.repository && c.prefix === writer.mode!.prefix && (!opts.topic || c.database_identity === writer.databaseIdentity),
          "restored control does not identify this installation");
        requireThat((await writer.marker()).baseline === c.baseline && c.baseline, "restore needs the matching pinned Git baseline");
        const head = await writer.ref(), chain = await writer.chain(head, c.baseline), prior = chain.get(c.projected);
        requireThat(c.active || head === c.projected && isDeepStrictEqual((await writer.marker()).heads,[head]), "inactive publication differs from reversal");
        if (opts.topic) { requireThat(!(await writer.topicEvidence(tx)).pending,"cannot repair guards during admission"); await writer.checkAdmissionHistory(tx,chain); }
        const group = await writer.group(tx);
        requireThat(prior && isDeepStrictEqual(members(prior.snapshot), group), "restored membership differs from the published projection");
        requireThat(!c.active || isDeepStrictEqual(await writer.textGroup(tx, group), prior.snapshot), "restored SQL differs from its recorded Git projection");
        const trigger = opts.topic ? "lor_topic" : "lor_dated";
        for (const table of ["page", "page_version"]) for (const kind of ["guard", "truncate"])
          await tx.unsafe(`DROP TRIGGER IF EXISTS ${trigger}_${kind} ON public.${table}`);
        const ddl = opts.topic ? TOPIC_GUARDS : DATED_GUARDS;
        // Repair the function body as well as trigger wiring after validating the saved projection.
        await tx.unsafe(ddl.slice(ddl.indexOf("CREATE FUNCTION")).replace("CREATE FUNCTION", "CREATE OR REPLACE FUNCTION"));
        await writer.guards(tx);
        requireThat(await writer.ref() === head, "ref raced guard restore");
      });
    } finally { await writer.close(); }
  }
  static async removeGuards(opts: CoreOptions, confirmation: string): Promise<void> {
    requireThat((opts.dated || opts.topic) && confirmation === (opts.topic ? TOPIC_CONFIRMATION : DATED_CONFIRMATION), "explicit guard removal confirmation is required");
    const writer = await this.connect(opts).catch(unavailable);
    try { await writer.teardown(); } finally { await writer.close(); }
  }
  /** Operator hook which verifies identity/history/projection but does not complete pending files.
   * Caller runs under the topic advisory lock; callbacks are trusted code, never vault data. */
  static async observe<T>(opts: CoreOptions, fn: (verified: { installation: string; baseline: string; revision: string; snapshot: Snapshot; active: boolean; enrolling: boolean; projected: string | null; format: number; admission: AdmissionEvidence | null }, tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    requireThat(opts.topic, "installed topic observation required");
    const writer = await this.connect(opts).catch(unavailable);
    try { return await writer.lock(async tx => fn(await writer.inspectForCapture(tx), tx)); }
    finally { await writer.close(); }
  }
  /** Trusted matched-capture hook. Caller holds both advisory locks before any page access.
   * Verifies active or inactive ownership without completing pending file installation. */
  async inspectForCapture(tx: postgres.TransactionSql) {
    return this.inspectTopic(tx, "capture");
  }
  /** Caller holds the topic lock. Prove membership even when the private
   * ref still names the parent. Never expose a prepared snapshot for use. */
  async checkInventoryForServing(tx: postgres.TransactionSql): Promise<void> {
    await this.inspectTopic(tx, "inventory");
  }
  private async inspectTopic(tx: postgres.TransactionSql, purpose: "capture" | "inventory") {
    requireThat(this.opts.topic, "installed topic capture required");
    await checkConnection(tx, localDatabase(this.opts.databaseUrl)).catch(unavailable);
    await this.location().catch(unavailable);
    await this.guards(tx, true).catch(unavailable);
    const [c] = await readWriterControls(tx, "lor_topic_writer", true);
    requireThat(c?.repository === this.opts.repository, "matching installation required");
    requireThat((c.baseline === null) === (c.projected === null), "partial SQL installation pointers refused");
    const proof = await this.topicEvidence(tx);
    requireThat(!proof.pending, "pending admission requires the exact operator resume");
    let prepared: string | undefined;
    if (c.active) {
      if (purpose === "capture") await this.resumePublication(tx, c.baseline, c.projected).catch(unavailable);
      else prepared = (await this.preparedPublication(tx, c.baseline, c.projected).catch(unavailable))?.candidate;
    } else {
      const marker = await this.marker().catch(unavailable);
      requireThat(c.baseline && c.baseline === marker.baseline && marker.heads.length === 1 &&
        marker.heads[0] === c.projected && await this.ref() === c.projected, "reversed publication differs");
    }
    if (c.baseline === null) {
      requireThat(c.active, "unfinished inactive enrollment refused");
      const revision = prepared ?? await this.ref(), state = await this.load(revision), group = await this.group(tx);
      requireThat(state.parent === null && !state.receipts.length && !state.sessions?.length &&
        (await this.marker()).baseline === revision && fingerprint(state.snapshot) === c.enrollment_pin &&
        isDeepStrictEqual(members(state.snapshot), group) && isDeepStrictEqual(await readGroup(tx, group), state.snapshot),
        "unfinished enrollment differs from its pinned publication");
      return { installation: this.markerId!, baseline: revision, revision, snapshot: structuredClone(state.snapshot), active: true, enrolling: true, projected: null, format: proof.format, admission: proof.evidence ?? null };
    }
    const revision = prepared ?? await this.ref(), chain = await this.chain(revision, c.baseline), prior = chain.get(c.projected), state = chain.get(revision)!;
    await this.checkAdmissionHistory(tx,chain);
    requireThat(prior && isDeepStrictEqual(members(prior.snapshot), await this.group(tx)), "ownership differs from history");
    requireThat(!c.active || isDeepStrictEqual(await this.textGroup(tx, members(prior.snapshot)), prior.snapshot), "projection differs from history");
    return { installation: this.markerId!, baseline: c.baseline as string, revision, snapshot: structuredClone(state.snapshot), active: c.active as boolean, enrolling: false, projected: c.projected as string, format: proof.format, admission: proof.evidence ?? null };
  }
  /** Holds ownership while the caller reads; use this for every trial read, including direct handlers. */
  async read<T>(read: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    return this.lock(async (tx) => {
      const { state } = await this.reconcile(tx);
      await tx`SELECT set_config(${this.schema + '.writing'}, '', true)`;
      return readPublishedPages(tx, state.snapshot.pages, read);
    });
  }
  async ensureFresh(): Promise<void> { await this.read(async () => {}); }
  async status() {
    return this.lock(async tx => {
      const { state } = await this.reconcile(tx);
      return { ...await this.control(tx), members: await this.group(tx), ...(this.mode ? { sessions: structuredClone(state.sessions ?? []) } : {}) };
    });
  }
  async update(input: UpdatePageInput, operationId?: string): Promise<UpdateResult> {
    return this.mutate(input, operationId);
  }
  private async mutate(input: UpdatePageInput, operationId?: string, draftDigest?: string): Promise<UpdateResult> {
    if (operationId !== undefined) WriterOperation.parse(operationId);
    const request = canonical(input, draftDigest !== undefined);
    input = { ...request, dryRun: input.dryRun };
    let publication: { page_id: string; version: number; revision: string } | undefined;
    let committed = false;
    try {
      const result = await this.lock(async (tx) => {
        // Reconcile rechecks installation, subject links and the complete
        // history under this handle's lock, including across a format change.
        const { state, head } = await this.reconcile(tx);
        const page = state.snapshot.pages.find((p) => p.slug === input.slug);
        requireThat(page, "page is not enrolled; use the ordinary writer");
        const prior = state.receipts.find((r) => r.id === operationId);
        if (prior) {
          if (!isDeepStrictEqual(prior.request, request)) throw new Refused("operation-id-reused", "operation ID belongs to a different edit");
          throw new Refused("already-published", "this edit was published; reread the page", { page_id: prior.page_id, version: prior.version });
        }
        if (input.append !== undefined && operationId === undefined) throw new Refused("operation-id-required", "an enrolled append needs a stable operation ID");
        if (this.mode) {
          if (draftDigest !== undefined) {
            requireThat(operationId && input.via === "file" && this.mode.files.importDraft, "file imports need an ID and draft verifier");
            if (input.base !== page.head_version) throw new Refused("stale-base",
              `page ${page.slug} is at version ${page.head_version}, not ${input.base}: reread before importing`,
              { head_version: page.head_version, head_body: page.body });
            const body = await this.mode!.files.importDraft(this.context(state, head, state.snapshot), input.slug, draftDigest);
            requireThat(body === input.body, "file draft changed during import");
          } else {
            if (state.sessions?.some(s => s.slug === input.slug)) throw new Refused("file-session",
              "this page has an active file session. Keep the draft until the session closes.");
            await this.mode!.files.writable(this.context(state, head, state.snapshot), input.slug);
          }
        }
        await this.authorize(tx);
        // Load real page behavior only after the explicit trial environment and connection pass.
        const { updatePageInTransaction } = await import("../src/server/memory/pages.js");
        const result = await updatePageInTransaction(tx, input);
        if (!result.changed || result.dry_run) {
          if (draftDigest !== undefined && !result.dry_run && (state.sessions?.some(s => s.slug === input.slug) || this.opts.topic && operationId)) {
            const next = { ...state, admission: undefined, parent: head, sessions: (state.sessions ?? []).filter(s => s.slug !== input.slug), receipts: [...state.receipts,
              ...(this.opts.topic && operationId ? [{ id: operationId, request, page_id: page.id, version: page.head_version }] : [])] };
            const revision = await this.publish(next, head, revision => { publication = { page_id: page.id, version: page.head_version, revision }; }).catch(unavailable);
            await this.files(next, revision, state.snapshot);
            await tx`UPDATE ${tx.unsafe(this.schema + ".control")} SET projected = ${revision}`;
            await this.opts.boundary?.("after-projection", tx);
            requireThat(await this.ref() === revision, "ref raced file session release");
          }
          return result;
        }
        const snapshot = await this.textGroup(tx, members(state.snapshot));
        const receipts = [...state.receipts, ...(operationId ? [{ id: operationId, request, page_id: page.id, version: result.page.version }] : [])];
        const next = { snapshot, receipts, parent: head, sessions: (state.sessions ?? []).filter(s => draftDigest === undefined || s.slug !== input.slug) };
        const revision = await this.publish(next, head, (revision) => {
          publication = { page_id: page.id, version: result.page.version, revision };
        }).catch(unavailable);
        await this.files(next, revision, state.snapshot);
        await tx`UPDATE ${tx.unsafe(this.schema + ".control")} SET projected = ${revision}`;
        await this.opts.boundary?.("after-projection", tx);
        requireThat(await this.ref() === revision, "topic ref raced projection");
        return result;
      });
      committed = true;
      await this.opts.boundary?.("after-commit");
      return result;
    } catch (err) {
      if (publication) throw new Refused(committed ? "already-published" : "publication-pending",
        "this edit is published; reconcile and reread instead of appending again", publication);
      throw err;
    }
  }
  /** First creates use the real create transaction; membership expands only after publication. */
  async create(input: CreatePageInput, operationId?: string): Promise<PageView & { warnings: string[] }> {
    requireThat(this.opts.dated && validDatedSlug(input.slug), "only a valid new date uses this writer");
    if (operationId !== undefined) WriterOperation.parse(operationId);
    const schema = CreateRequest.omit({ kind: true }).extend({ sourceRef: z.string().nullable().optional(), note: z.string().nullable().optional(),
      entityId: z.null().optional(), intentId: z.null().optional() });
    schema.parse(input);
    const request = CreateRequest.parse({ kind: "create", slug: input.slug, title: input.title, body: input.body,
      via: input.via, sourceRef: input.sourceRef ?? null, note: input.note ?? null });
    const { kind: _kind, ...canonicalInput } = request;
    input = canonicalInput;
    let publication: { page_id: string; version: number; revision: string } | undefined, committed = false;
    try {
      const result = await this.lock(async tx => {
        const { state, head } = await this.reconcile(tx);
        const prior = state.receipts.find(r => r.id === operationId);
        if (prior) {
          if (!isDeepStrictEqual(prior.request, request)) throw new Refused("operation-id-reused", "operation ID belongs to a different edit");
          throw new Refused("already-published", "this create was published; reread", { page_id: prior.page_id, version: prior.version });
        }
        if (state.snapshot.pages.some(p => p.slug === input.slug)) {
          throw new Refused("page-exists", `slug already exists: update ${input.slug} instead`, { existing: input.slug });
        }
        await this.opts.dated!.files.writable(this.context(state, head, state.snapshot), input.slug);
        await this.authorize(tx);
        const { createPageInTransaction } = await import("../src/server/memory/pages.js");
        const result = await createPageInTransaction(tx, input);
        const [page] = await tx<Member[]>`SELECT id, slug FROM public.page WHERE slug = ${input.slug}`;
        requireThat(page, "created page missing");
        const snapshot = await readGroup(tx, [...members(state.snapshot), page]);
        const next = { snapshot, parent: head, sessions: state.sessions ?? [], receipts: [...state.receipts,
          ...(operationId ? [{ id: operationId, request, page_id: page.id, version: result.version }] : [])] };
        const revision = await this.publish(next, head, revision => { publication = { page_id: page.id, version: result.version, revision }; }).catch(unavailable);
        await this.files(next, revision, state.snapshot);
        await this.register(tx, [page]);
        await tx`UPDATE ${tx.unsafe(this.schema + ".control")} SET projected = ${revision}`;
        await this.opts.boundary?.("after-projection", tx);
        requireThat(await this.ref() === revision, "ref raced create");
        return result;
      });
      committed = true; await this.opts.boundary?.("after-commit"); return result;
    } catch (err) {
      if (publication) throw new Refused(committed ? "already-published" : "publication-pending", "create published; reconcile and reread", publication);
      throw err;
    }
  }
  /** Persist file ownership in Git before an editor writes. Repeating the same open is harmless. */
  async beginSession(slug: string, version: number, id: string): Promise<void> {
    WriterOperation.parse(id);
    await this.sessionChange(slug, async (state, head) => {
      const p = state.snapshot.pages.find(p => p.slug === slug);
      requireThat(p && p.head_version === version, "file session requires the current published version");
      const prior = state.sessions?.find(s => s.slug === slug || s.id === id);
      if (prior) { requireThat(prior.id === id && prior.slug === slug && prior.version === version, "file session already owned"); return false; }
      await this.mode!.files.writable(this.context(state, head, state.snapshot), slug);
      state.sessions = [...state.sessions ?? [], { id, slug, version, base: head }]; return true;
    });
  }
  /** Only a saved, clean session can be abandoned. A dirty session requires explicit import. */
  async endSession(slug: string, id: string): Promise<void> {
    await this.sessionChange(slug, async (state, head) => {
      requireThat(state.sessions?.some(s => s.slug === slug && s.id === id), "unknown file session");
      const unclaimed = { ...state, sessions: (state.sessions ?? []).filter(s => s.slug !== slug) };
      await this.mode!.files.writable(this.context(unclaimed, head, state.snapshot), slug);
      state.sessions = unclaimed.sessions; return true;
    });
  }
  private async sessionChange(slug: string, change: (state: State, head: string) => Promise<boolean>) {
    requireThat(this.mode && (this.opts.dated ? validDatedSlug(slug) : validInstalledTopicSlug(slug)), "file sessions require an enrolled date");
    let published: string | undefined;
    try {
      await this.lock(async tx => {
        const { state, head } = await this.reconcile(tx), next = structuredClone(state);
        if (!await change(next, head)) return;
        next.parent = head; delete next.admission;
        const revision = await this.publish(next, head, revision => { published = revision; }).catch(unavailable);
        await this.files(next, revision, state.snapshot);
        await tx`UPDATE ${tx.unsafe(this.schema + ".control")} SET projected = ${revision}`;
        await this.opts.boundary?.("after-projection", tx);
        requireThat(await this.ref() === revision, "ref raced file session");
      });
    } catch (err) { if (published) throw new Refused("publication-pending", "file session published; reconcile before editing", { revision: published }); throw err; }
  }
  async importReviewed(review: { installation: string; slug: string; base: number; body: string; digest: string }, operationId: string) {
    requireThat(this.opts.topic && review.installation === this.markerId, "review belongs to another installation");
    return this.importFile(review.slug, review.base, review.body, review.digest, operationId);
  }
  async importFile(slug: string, base: number, body: string, observedDigest: string, operationId: string) {
    requireThat(this.mode && /^[a-f0-9]{64}$/.test(observedDigest), "file import needs an observed digest");
    return this.mutate({ slug, base, body, via: "file", sourceRef: operationId, note: "file-edit" }, operationId, observedDigest);
  }
  /** Reconcile later edits and atomically hand those exact rows back to the original writer. */
  async reverse(): Promise<void> {
    await this.lock(async (tx) => {
      const { state } = await this.reconcile(tx);
      requireThat(!state.sessions?.length, "close or preserve file sessions before reversal");
      if (this.mode) for (const p of state.snapshot.pages) await this.mode!.files.writable(this.context(state, await this.ref(), state.snapshot), p.slug);
      await tx`UPDATE ${tx.unsafe(this.schema + ".control")} SET active = false`;
    });
  }
  /** Only after reverse; removes this rehearsal's triggers/control without touching pages or Git. */
  async teardown(): Promise<void> {
    await this.lock(async (tx) => {
      const [c] = await readWriterControls(tx, this.schema, true);
      if (this.mode) requireThat(c && (this.opts.topic ? [2, 3, 4].includes(c.format) : c?.format === 1) && c.marker === this.markerId && c.prefix === this.mode.prefix && (!this.opts.topic || c.database_identity === this.databaseIdentity), "dated installation differs");
      requireThat(c && !c.active && c.repository === this.opts.repository, "reverse before removing trial guards");
      if (this.opts.topic) {
        requireThat(c.baseline && (await this.marker()).baseline === c.baseline, "inactive pinned installation differs");
        const head = await this.ref(), chain = await this.chain(head, c.baseline), prior = chain.get(c.projected);
        requireThat(head === c.projected && isDeepStrictEqual((await this.marker()).heads,[head]), "inactive publication differs from reversal");
        requireThat(!(await this.topicEvidence(tx)).pending,"cannot remove guards during admission"); await this.checkAdmissionHistory(tx,chain);
        requireThat(prior && isDeepStrictEqual(members(prior.snapshot), await this.group(tx)), "inactive membership differs from history");
      }
      await tx`LOCK TABLE public.page, public.page_version IN EXCLUSIVE MODE`;
      if (this.mode) {
        const trigger = this.opts.topic ? "lor_topic" : "lor_dated";
        for (const table of ["page", "page_version"]) for (const kind of ["guard", "truncate"])
          await tx.unsafe(`DROP TRIGGER IF EXISTS ${trigger}_${kind} ON public.${table}`);
        // Keep the versioned inactive marker so stale processes cannot reactivate ownership.
        return;
      }
      await tx`DROP TRIGGER lor_topic_guard ON public.page`;
      await tx`DROP TRIGGER lor_topic_guard ON public.page_version`;
      await tx`DROP TRIGGER lor_topic_truncate ON public.page`;
      await tx`DROP TRIGGER lor_topic_truncate ON public.page_version`;
      await tx`DROP SCHEMA lor_topic_trial CASCADE`;
    });
  }
  async close(): Promise<void> { await this.db.end(); await this.directory.close(); }
}
