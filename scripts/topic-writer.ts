// Test-only Git-first writer. Never registered at app startup; see docs/topic-writer.md.
import { constants } from "node:fs";
import { lstat, mkdir, open, readFile, realpath, writeFile, type FileHandle } from "node:fs/promises";
import { userInfo } from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import postgres from "postgres";
import { z } from "zod";
import { Refused } from "../src/server/errors.js";
import type { UpdatePageInput, UpdateResult } from "../src/server/memory/pages.js";
import { ArchiveRefusal, ArchivePage, ArchiveVersion, archiveGit as git, blob, checkConnection, localDatabase,
  makeTree, pinnedFiles, readSnapshot, validateSnapshot, type Snapshot } from "./page-archive.js";

export const TOPIC_REF = "refs/lor/topic-pages";
const ZERO = "0".repeat(40), MARKER = "lor-topic-rehearsal-1\n";
const oid = z.string().regex(/^[a-f0-9]{40}$/);
const Operation = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9:._-]{0,127}$/);
const Request = z.object({
  slug: z.string(), via: z.enum(["ui", "agent", "seed"]), sourceRef: z.string().nullable(), note: z.string().nullable(),
  base: z.number().int().positive().optional(), body: z.string().optional(), find: z.string().optional(),
  replace: z.string().optional(), append: z.string().optional(), title: z.string().optional(),
}).strict();
const Receipt = z.object({ id: Operation, request: Request, page_id: ArchivePage.shape.id, version: ArchivePage.shape.head_version }).strict();
const Manifest = z.object({
  format: z.literal("lor-topic-writer-1"), parent: oid.nullable(),
  pages: z.array(ArchivePage.omit({ body: true })), versions: z.array(ArchiveVersion.omit({ body: true })),
  receipts: z.array(Receipt),
}).strict();
type Receipt = z.infer<typeof Receipt>;
interface State { snapshot: Snapshot; receipts: Receipt[]; parent: string | null }
export interface Member { id: string; slug: string }
export interface TrialOptions {
  databaseUrl: string;
  /** A new disposable repository made by createTrialRepository, always explicit and absolute. */
  repository: string;
  /** Deterministic fault boundary for the rehearsal, never a retry mechanism. */
  boundary?: (point: "before-ref" | "after-ref" | "after-projection" | "after-commit", tx?: postgres.TransactionSql) => Promise<void>;
}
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
function canonical(input: UpdatePageInput) {
  Request.extend({ sourceRef: Request.shape.sourceRef.optional(), note: Request.shape.note.optional(),
    dryRun: z.boolean().optional() }).parse(input);
  return Request.parse({ slug: input.slug, via: input.via, sourceRef: input.sourceRef ?? null, note: input.note ?? null,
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

// Separate schema, installed only after connection identity checks. This guards old processes
// and direct SQL, not a hostile database owner who can drop triggers or spoof the transaction GUC.
const GUARDS = `
CREATE SCHEMA lor_topic_trial;
CREATE TABLE lor_topic_trial.control (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton), repository text NOT NULL,
  baseline text, projected text, active boolean NOT NULL DEFAULT true
);
CREATE TABLE lor_topic_trial.member (id uuid PRIMARY KEY, slug text UNIQUE NOT NULL);
CREATE FUNCTION lor_topic_trial.guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE affected boolean;
BEGIN
  IF NOT (SELECT active FROM lor_topic_trial.control) THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  IF TG_OP = 'TRUNCATE' THEN affected := true;
  ELSIF TG_TABLE_NAME = 'page' THEN
    affected := EXISTS (SELECT 1 FROM lor_topic_trial.member m
      WHERE m.id IN (OLD.id, NEW.id) OR m.slug IN (OLD.slug, NEW.slug));
  ELSE
    affected := EXISTS (SELECT 1 FROM lor_topic_trial.member m WHERE m.id IN (OLD.page_id, NEW.page_id));
  END IF;
  IF affected AND current_setting('lor_topic_trial.writing', true) IS DISTINCT FROM txid_current()::text THEN
    RAISE EXCEPTION 'enrolled topic requires the Git writer' USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
CREATE TRIGGER lor_topic_guard BEFORE INSERT OR UPDATE OR DELETE ON public.page
  FOR EACH ROW EXECUTE FUNCTION lor_topic_trial.guard();
CREATE TRIGGER lor_topic_guard BEFORE INSERT OR UPDATE OR DELETE ON public.page_version
  FOR EACH ROW EXECUTE FUNCTION lor_topic_trial.guard();
CREATE TRIGGER lor_topic_truncate BEFORE TRUNCATE ON public.page
  FOR EACH STATEMENT EXECUTE FUNCTION lor_topic_trial.guard();
CREATE TRIGGER lor_topic_truncate BEFORE TRUNCATE ON public.page_version
  FOR EACH STATEMENT EXECUTE FUNCTION lor_topic_trial.guard();`;

export class TopicWriter {
  private constructor(private db: postgres.Sql, private opts: TrialOptions, private directory: FileHandle, private identity: { dev: bigint; ino: bigint }) {}
  private get repo() { return `/proc/${process.pid}/fd/${this.directory.fd}`; }
  private async location() {
    const now = await lstat(path.join(this.opts.repository, ".git"), { bigint: true });
    requireThat(now.dev === this.identity.dev && now.ino === this.identity.ino, "trial repository moved");
  }
  private async ref(): Promise<string> {
    await this.location().catch(unavailable);
    return git(this.repo, ["rev-parse", "--verify", TOPIC_REF])
      .then((out) => oid.parse(out.toString().trim())).catch(unavailable);
  }
  private static async connect(opts: TrialOptions): Promise<TopicWriter> {
    requireThat(process.env.LOR_ENV_FILE === "/dev/null" && process.env.LOR_NO_JOBS === "1", "the trial requires LOR_ENV_FILE=/dev/null and LOR_NO_JOBS=1");
    const target = localDatabase(opts.databaseUrl);
    requireThat(target.database.endsWith("_test"), "a dedicated local *_test database is required");
    requireThat(process.platform === "linux", "the rehearsal requires Linux directory anchoring");
    requireThat(path.isAbsolute(opts.repository) && path.normalize(opts.repository) === opts.repository &&
      await realpath(opts.repository) === opts.repository, "an explicit canonical trial repository is required");
    const directory = await open(path.join(opts.repository, ".git"), constants.O_DIRECTORY | constants.O_NOFOLLOW);
    let db: postgres.Sql | undefined;
    try {
      requireThat(await readFile(path.join(opts.repository, ".git/lor-topic-rehearsal"), "utf8") === MARKER, "foreign trial repository");
      db = postgres({ ...target, username: userInfo().username, password: () => "", ssl: false, max: 1,
        prepare: false, fetch_types: false, connect_timeout: 5, onnotice: () => {},
        connection: { application_name: "lor-topic-trial", search_path: "public", timezone: "UTC" } });
      await db.begin((tx) => checkConnection(tx, target));
      return new TopicWriter(db, opts, directory, await directory.stat({ bigint: true }));
    } catch (err) { await db?.end(); await directory.close(); throw err; }
  }
  private async lock<T>(fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    return await this.db.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(190027, 1)`;
      await this.location().catch(unavailable);
      return fn(tx);
    }) as T;
  }
  private async authorize(tx: postgres.TransactionSql) {
    await tx`SELECT set_config('lor_topic_trial.writing', txid_current()::text, true)`;
  }
  private async control(tx: postgres.TransactionSql) {
    const [c] = await tx<{ repository: string; baseline: string | null; projected: string | null; active: boolean }[]>`
      SELECT repository, baseline, projected, active FROM lor_topic_trial.control FOR UPDATE`;
    requireThat(c && c.active && c.repository === this.opts.repository, "trial ownership is inactive or belongs to another repository");
    return c;
  }
  private async group(tx: postgres.TransactionSql): Promise<Member[]> {
    const rows = await tx<Member[]>`SELECT id, slug FROM lor_topic_trial.member ORDER BY slug`;
    return rows.map(({ id, slug }) => ({ id, slug }));
  }
  private async publish(state: State, previous: string | null, published?: (revision: string) => void): Promise<string> {
    const files = new Map<string, string>();
    const snapshot = validateGroup(state.snapshot);
    for (const p of snapshot.pages) files.set(`${p.slug}.md`, p.body);
    for (const v of snapshot.versions) {
      const head = snapshot.pages.find((p) => p.id === v.page_id)!.head_version;
      if (head !== v.version) files.set(`.lor/history/${v.page_id}/${v.version}.md`, v.body);
    }
    const manifest = Manifest.parse({ format: "lor-topic-writer-1", parent: previous,
      pages: snapshot.pages.map(({ body, ...p }) => p), versions: snapshot.versions.map(({ body, ...v }) => v), receipts: state.receipts });
    files.set(".lor/manifest.json", JSON.stringify(manifest, null, 2) + "\n");
    const tree = await makeTree(this.repo, files);
    const revision = (await git(this.repo, ["commit-tree", tree, ...(previous ? ["-p", previous] : [])], "LoR fictional topic revision\n")).toString().trim();
    await this.opts.boundary?.("before-ref");
    await this.location().catch(unavailable);
    await git(this.repo, ["update-ref", TOPIC_REF, revision, previous ?? ZERO]);
    published?.(revision);
    await this.opts.boundary?.("after-ref");
    return revision;
  }
  private async load(revision: string): Promise<State> {
    const files = await pinnedFiles(this.repo, revision), metadata = files.get(".lor/manifest.json");
    requireThat(metadata, "topic metadata is missing");
    const manifest = Manifest.parse(JSON.parse(await blob(this.repo, metadata)));
    const expected = new Set([".lor/manifest.json"]);
    const pages = [];
    for (const p of manifest.pages) {
      // Validate the path before asking Git for a blob. Never read working files.
      validateGroup({ pages: [{ ...p, body: "" }], versions: [{ page_id: p.id, version: p.head_version,
        title: p.title, body: "", via: "seed", source_ref: null, note: null, created_at: p.updated_at }] });
      const name = `${p.slug}.md`, file = files.get(name);
      requireThat(file, "topic body is missing"); expected.add(name);
      pages.push({ ...p, body: await blob(this.repo, file) });
    }
    const versions = [];
    for (const v of manifest.versions) {
      const p = pages.find((p) => p.id === v.page_id);
      requireThat(p, "orphan topic history");
      let body = p.body;
      if (v.version !== p.head_version) {
        const name = `.lor/history/${v.page_id}/${v.version}.md`, file = files.get(name);
        requireThat(file, "topic history body is missing"); expected.add(name); body = await blob(this.repo, file);
      }
      versions.push({ ...v, body });
    }
    requireThat(files.size === expected.size && [...files.keys()].every((p) => expected.has(p)), "unexpected topic paths");
    const snapshot = validateGroup({ pages, versions });
    const ids = new Set<string>();
    for (const receipt of manifest.receipts) {
      const p = pages.find((p) => p.id === receipt.page_id);
      requireThat(!ids.has(receipt.id) && p && receipt.request.slug === p.slug && receipt.version <= p.head_version, "invalid topic receipt");
      ids.add(receipt.id);
    }
    const parents = (await git(this.repo, ["rev-list", "--parents", "-n", "1", revision])).toString().trim().split(" ");
    requireThat(isDeepStrictEqual(parents, [revision, ...(manifest.parent ? [manifest.parent] : [])]), "unexpected topic ancestry");
    return { snapshot, receipts: manifest.receipts, parent: manifest.parent };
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
          requireThat(isDeepStrictEqual(members(before.snapshot), members(after.snapshot)) &&
            isDeepStrictEqual(after.receipts.slice(0, before.receipts.length), before.receipts), "topic membership or receipts changed");
        }
        return chain;
      }
      next = state.parent;
    }
    throw new Refused("topic-writer-unavailable", "topic ref is not descended from the pinned snapshot");
  }
  private async project(tx: postgres.TransactionSql, snapshot: Snapshot) {
    await this.authorize(tx);
    for (const p of snapshot.pages) {
      await tx`DELETE FROM public.page_version WHERE page_id = ${p.id}`;
      await tx`INSERT INTO public.page (id, slug, title, entity_id, intent_id, head_version, body, in_digest, created_at, updated_at)
        VALUES (${p.id}, ${p.slug}, ${p.title}, ${p.entity_id}, ${p.intent_id}, ${p.head_version}, ${p.body}, ${p.in_digest},
          ${tx.typed(p.created_at, 25)}::timestamptz, ${tx.typed(p.updated_at, 25)}::timestamptz)
        ON CONFLICT (id) DO UPDATE SET title = excluded.title, body = excluded.body, head_version = excluded.head_version,
          updated_at = excluded.updated_at`;
    }
    for (const v of snapshot.versions) {
      await tx`INSERT INTO public.page_version (page_id, version, title, body, via, source_ref, note, created_at)
        VALUES (${v.page_id}, ${v.version}, ${v.title}, ${v.body}, ${v.via}, ${v.source_ref}, ${v.note}, ${tx.typed(v.created_at, 25)}::timestamptz)`;
    }
  }
  private async reconcile(tx: postgres.TransactionSql): Promise<{ state: State; head: string }> {
    const c = await this.control(tx), head = await this.ref();
    requireThat(c.baseline && c.projected, "unfinished enrollment: reopen to finish it");
    const chain = await this.chain(head, c.baseline), prior = chain.get(c.projected), state = chain.get(head)!;
    requireThat(prior, "projected revision is not in topic ancestry");
    const group = await this.group(tx);
    requireThat(isDeepStrictEqual(members(state.snapshot), group), "topic membership differs from ownership");
    const current = await readGroup(tx, group);
    requireThat(isDeepStrictEqual(current, prior.snapshot), "topic view diverged from its recorded projection");
    if (head !== c.projected) {
      await this.project(tx, state.snapshot);
      await this.opts.boundary?.("after-projection", tx);
      requireThat(isDeepStrictEqual(await readGroup(tx, group), state.snapshot), "topic projection differs");
      await tx`UPDATE lor_topic_trial.control SET projected = ${head}`;
    }
    requireThat(await this.ref() === head, "topic ref raced reconciliation");
    return { state, head };
  }
  static async enroll(opts: TrialOptions, expected: Member[]): Promise<TopicWriter> {
    const writer = await this.connect(opts).catch(unavailable);
    try {
      await writer.lock(async (tx) => {
        await tx`LOCK TABLE public.page, public.page_version IN EXCLUSIVE MODE`;
        const candidates = await tx<Member[]>`SELECT id, slug FROM public.page
          WHERE slug LIKE 'topics/%' AND NOT in_digest AND entity_id IS NULL AND intent_id IS NULL`;
        const group = members(validateGroup(await readGroup(tx, candidates)));
        requireThat(isDeepStrictEqual(group, expected), "eligible topics differ from explicit enrollment");
        requireThat((await git(writer.repo, ["for-each-ref", "--format=%(refname)", "refs/lor/"]).catch(unavailable)).length === 0, "trial already has a private ref");
        await tx.unsafe(GUARDS);
        await tx`INSERT INTO lor_topic_trial.control (repository) VALUES (${opts.repository})`;
        for (const p of group) await tx`INSERT INTO lor_topic_trial.member (id, slug) VALUES (${p.id}, ${p.slug})`;
      });
      await writer.finishEnrollment();
      return writer;
    } catch (err) { await writer.close(); throw err; }
  }
  private async finishEnrollment() {
    await this.lock(async (tx) => {
      const c = await this.control(tx);
      if (c.baseline) { await this.reconcile(tx); return; }
      const snapshot = await readGroup(tx, await this.group(tx));
      const refs = (await git(this.repo, ["for-each-ref", "--format=%(objectname)", TOPIC_REF]).catch(unavailable)).toString().trim();
      const revision = refs || await this.publish({ snapshot, receipts: [], parent: null }, null).catch(unavailable);
      const state = await this.load(revision).catch(unavailable);
      requireThat(state.parent === null && state.receipts.length === 0 && isDeepStrictEqual(state.snapshot, snapshot), "unfinished enrollment differs from snapshot");
      await tx`UPDATE lor_topic_trial.control SET baseline = ${revision}, projected = ${revision}`;
    });
  }
  /** Open and reconcile before any trial client starts. Never serves an unverified view. */
  static async open(opts: TrialOptions): Promise<TopicWriter> {
    const writer = await this.connect(opts).catch(unavailable);
    try { await writer.finishEnrollment(); return writer; } catch (err) { await writer.close(); throw err; }
  }
  /** Restore a missing group from pinned Git; unrelated rows may coexist. No existing ownership. */
  static async rebuild(opts: TrialOptions, baseline: string): Promise<TopicWriter> {
    oid.parse(baseline);
    const writer = await this.connect(opts).catch(unavailable);
    try {
      await writer.lock(async (tx) => {
        await tx`LOCK TABLE public.page, public.page_version IN EXCLUSIVE MODE`;
        const head = await writer.ref(), chain = await writer.chain(head, baseline), state = chain.get(head)!;
        const [collision] = await tx`SELECT 1 FROM public.page
          WHERE id IN ${tx(state.snapshot.pages.map((p) => p.id))}
             OR slug IN ${tx(state.snapshot.pages.map((p) => p.slug))} LIMIT 1`;
        requireThat(!collision, "rebuild collides with an existing page ID or slug");
        await tx.unsafe(GUARDS);
        await tx`INSERT INTO lor_topic_trial.control (repository, baseline, projected) VALUES (${opts.repository}, ${baseline}, ${head})`;
        for (const p of state.snapshot.pages) await tx`INSERT INTO lor_topic_trial.member (id, slug) VALUES (${p.id}, ${p.slug})`;
        await writer.project(tx, state.snapshot);
        requireThat(isDeepStrictEqual(await readGroup(tx, members(state.snapshot)), state.snapshot), "rebuilt topic view differs");
        requireThat(await writer.ref() === head, "topic ref raced rebuild");
      });
      return writer;
    } catch (err) { await writer.close(); throw err; }
  }
  /** Holds ownership while the caller reads; use this for every trial read, including direct handlers. */
  async read<T>(read: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
    return this.lock(async (tx) => {
      await this.reconcile(tx);
      await tx`SELECT set_config('lor_topic_trial.writing', '', true)`;
      return read(tx);
    });
  }
  async ensureFresh(): Promise<void> { await this.read(async () => {}); }
  async status() {
    return this.read(async (tx) => ({ ...await this.control(tx), members: await this.group(tx) }));
  }
  async update(input: UpdatePageInput, operationId?: string): Promise<UpdateResult> {
    if (operationId !== undefined) Operation.parse(operationId);
    const request = canonical(input);
    input = { ...request, dryRun: input.dryRun };
    let publication: { page_id: string; version: number; revision: string } | undefined;
    let committed = false;
    try {
      const result = await this.lock(async (tx) => {
        const { state, head } = await this.reconcile(tx);
        const page = state.snapshot.pages.find((p) => p.slug === input.slug);
        requireThat(page, "page is not enrolled; use the ordinary writer");
        const prior = state.receipts.find((r) => r.id === operationId);
        if (prior) {
          if (!isDeepStrictEqual(prior.request, request)) throw new Refused("operation-id-reused", "operation ID belongs to a different edit");
          throw new Refused("already-published", "this edit was published; reread the page", { page_id: prior.page_id, version: prior.version });
        }
        if (input.append !== undefined && operationId === undefined) throw new Refused("operation-id-required", "an enrolled append needs a stable operation ID");
        await this.authorize(tx);
        // Load real page behavior only after the explicit trial environment and connection pass.
        const { updatePageInTransaction } = await import("../src/server/memory/pages.js");
        const result = await updatePageInTransaction(tx, input);
        if (!result.changed || result.dry_run) return result;
        const snapshot = await readGroup(tx, members(state.snapshot));
        const receipts = [...state.receipts, ...(operationId ? [{ id: operationId, request, page_id: page.id, version: result.page.version }] : [])];
        const revision = await this.publish({ snapshot, receipts, parent: head }, head, (revision) => {
          publication = { page_id: page.id, version: result.page.version, revision };
        }).catch(unavailable);
        await tx`UPDATE lor_topic_trial.control SET projected = ${revision}`;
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
  /** Reconcile later edits and atomically hand those exact rows back to the original writer. */
  async reverse(): Promise<void> {
    await this.lock(async (tx) => {
      await this.reconcile(tx);
      await tx`UPDATE lor_topic_trial.control SET active = false`;
    });
  }
  /** Only after reverse; removes this rehearsal's triggers/control without touching pages or Git. */
  async teardown(): Promise<void> {
    await this.lock(async (tx) => {
      const [c] = await tx`SELECT active, repository FROM lor_topic_trial.control FOR UPDATE`;
      requireThat(c && !c.active && c.repository === this.opts.repository, "reverse before removing trial guards");
      await tx`LOCK TABLE public.page, public.page_version IN EXCLUSIVE MODE`;
      await tx`DROP TRIGGER lor_topic_guard ON public.page`;
      await tx`DROP TRIGGER lor_topic_guard ON public.page_version`;
      await tx`DROP TRIGGER lor_topic_truncate ON public.page`;
      await tx`DROP TRIGGER lor_topic_truncate ON public.page_version`;
      await tx`DROP SCHEMA lor_topic_trial CASCADE`;
    });
  }
  async close(): Promise<void> { await this.db.end(); await this.directory.close(); }
}
