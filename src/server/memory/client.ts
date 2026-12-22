// One publisher per pool. Serving configuration opens only an explicitly activated writer.
// Keep this independent of a writer implementation so dated files can use it too.
import { publishedPage, refuseSubjectInstallation, requireOrdinaryPages } from "../../../scripts/subject-boundary.js";
import { sql, type Sql, type Tx } from "../../db/client.js";
import { possibleTopicMember } from "../../../scripts/topic-admission.js";
import { Refused } from "../errors.js";
import type { CreatePageInput, PageView, UpdatePageInput, UpdateResult } from "./pages.js";

export interface PageWriter {
  /** Only the explicit mixed coordinator can safely exclude frozen topic membership. */
  notesScope?: {
    topicSlugs: readonly string[];
    topicNamespace?: boolean;
    verifiedOmissions?: boolean;
    read<T>(reader: (tx: Tx) => Promise<T>, scope: { topics: boolean; dated: boolean }): Promise<T>;
  };
  managesAllReads?: boolean;
  select?(slug: string, operation?: "read" | "create" | "update" | "digest", probe?: Tx,
    ordinary?: (tx: Tx) => Promise<void>): Promise<boolean>;
  read<T>(reader: (tx: Tx) => Promise<T>, slug?: string): Promise<T>;
  create?(input: CreatePageInput, operationId?: string): Promise<PageView & { warnings: string[] }>;
  update(input: UpdatePageInput, operationId?: string): Promise<UpdateResult>;
}
interface Registration { writer: PageWriter; owns: (slug: string) => boolean; trial: boolean }
const clients = new WeakMap<Tx, Registration>();

// Only a live legacy registration may use Notes' dated-only SQL fallback.
export function notesReadScope(db: Tx): PageWriter["notesScope"] | null {
  const entry = clients.get(db);
  return entry ? entry.writer.notesScope ?? null : undefined;
}

/** Bootstrap preflight before opening or reconciling another publisher. */
export function requirePageWriterUnselected(db: Sql): void {
  if (clients.has(db)) throw new Refused("writer-already-selected", "this pool already has a page writer");
}

/** Trusted bootstrap only. The caller verifies the database and selected group. */
export function registerPageWriter(db: Sql, writer: PageWriter, slugs: readonly string[] | ((slug: string) => boolean), options?: { trial: true }): () => void {
  // Each writer reconciles in its own transaction. A query on a second
  // connection cannot see the first writer's still-uncommitted changes.
  requirePageWriterUnselected(db);
  const selected = typeof slugs === "function" ? slugs : new Set(slugs);
  const entry = { writer, trial: options?.trial === true, owns: typeof selected === "function" ? selected : (slug: string) => selected.has(slug) };
  clients.set(db, entry);
  return () => { if (clients.get(db) === entry) clients.delete(db); };
}

export function pageWriter(db: Tx, slug: string): PageWriter | undefined {
  const entry = clients.get(db);
  return entry?.owns(slug) ? entry.writer : undefined;
}

function currentRegistration(db: Tx, expected: Registration | undefined) {
  if (clients.get(db) !== expected) {
    throw new Refused("installed-topic-serving-unavailable", "the page writer changed during this request; keep your draft and reopen the page");
  }
  return expected?.writer;
}

/** Hold freshness through the complete read, including raw SQL in composite readers.
 * A bare transaction cannot prove ownership from the SQL rows alone.
 */
export async function withPageRead<T>(db: Tx, reader: (tx: Tx) => Promise<T>, slug?: string): Promise<T> {
  const groups = omissionGroups.get(db);
  if (groups) {
    if (groups.exact !== undefined && groups.exact !== slug ||
      (slug === undefined ? groups.topics || groups.dated : pageOmitted(db, slug))) throw pageUnavailable();
    return reader(db);
  }
  if (!("begin" in db)) {
    if (publishedPage(db, slug)) return reader(db);
    await refuseSubjectInstallation(db);
    throw pageUnavailable();
  }
  const entry = await initializePageWriter(db, slug);
  const registered = currentRegistration(db, entry);
  const writer = slug === undefined || registered?.managesAllReads ? registered : pageWriter(db, slug);
  if (!writer) return reader(db);
  return writer.read(writer.managesAllReads ? reader : tx => withSqlRead(tx, reader, slug), slug);
}

/** Keep operational facts available if a publisher is offline. Only
 * Markdown screens need to resolve links into both groups. A transaction
 * from outside this reader cannot establish which publishers were checked. */
export async function withSubjectRead<T>(db: Tx, reader: (tx: Tx) => Promise<T>, mode: "subjects" | "wiki-links" = "subjects"): Promise<T> {
  const groups = omissionGroups.get(db);
  if (groups) {
    if (groups.exact !== undefined) throw pageUnavailable();
    return reader(db);
  }
  const registered = currentRegistration(db, await initializePageWriter(db));
  if (!("begin" in db)) throw pageUnavailable();
  const links = mode === "wiki-links";
  const scope = registered?.notesScope;
  if (scope?.verifiedOmissions) {
    const choices = links ? [
      { topics: true, dated: true }, { topics: true, dated: false }, { topics: false, dated: true },
    ] : [{ topics: true, dated: false }];
    let entered = false;
    for (const choice of choices) {
      try {
        return await scope.read(tx => {
          entered = true;
          return reader(tx);
        }, choice);
      } catch (err) {
        // A callback can write. Never repeat one, even if it refused.
        if (entered || !(err instanceof Refused) || err.code !== "topic-writer-unavailable") throw err;
      }
    }
    return scope.read(reader, { topics: false, dated: false });
  }
  if (links && registered) return withPageRead(db, reader);
  return db.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(190027, 1)`;
    await requireOrdinaryPages(tx);
    return withSqlRead(tx, reader);
  }) as Promise<T>;
}

/** Preserve the verified caller's scope for nested lookups. Only use
 * after excluding subject installations on a SQL or legacy registration. */
export function withSqlRead<T>(tx: Tx, reader: (tx: Tx) => Promise<T>, exact?: string) {
  return withPageOmissions(tx, () => false,
    { topics: false, dated: false, topicCandidates: false, uncertainSubjects: false, exact }, () => reader(tx));
}

export const pageUnavailable = () => new Refused("topic-writer-unavailable",
  "Page storage or settings are unavailable. Keep your draft and ask the operator to check this group.");

/** SQL saves run inside selection so the approved inventory cannot change
 * before reading a base or returning an error. A publisher must instead
 * leave the selection transaction before acquiring its own mutation lock. */
export async function withPageWrite<T>(db: Sql, slug: string, operation: "create" | "update" | "digest",
  change: (tx: Tx) => Promise<T>, publish: (writer: PageWriter) => Promise<T>, subject = false): Promise<T> {
  const entry = await initializePageWriter(db, slug);
  const registered = currentRegistration(db, entry);
  if (registered?.managesAllReads && registered.select && !subject) {
    let result: { value: T } | undefined;
    const selected = await registered.select(slug, operation, db, async tx => {
      currentRegistration(db, entry);
      result = { value: await change(tx) };
    });
    if (result) return result.value;
    if (!selected) throw pageUnavailable();
    return publish(registered);
  }

  // A selected slug can collide with a *different* attached page. No
  // publisher creates subject links. Check both claims together before
  // even suggesting an existing target. Keep legacy dispatch for writers
  // without the application coordinator's verified omission scope.
  if (!subject || !registered?.notesScope?.verifiedOmissions) {
    const writer = await selectRegistered(db, entry, slug, db, operation);
    if (writer && (operation !== "create" || writer.create)) return publish(writer);
  }
  if (subject) {
    return withSubjectRead(db, tx => {
      if (pageOmissionGroups(tx)?.uncertainSubjects || pageOmitted(tx, slug)) {
        throw pageUnavailable();
      }
      return change(tx);
    });
  }
  return db.begin(tx => change(tx)) as Promise<T>;
}

export function requireOperationWriter(operationId: string | undefined): void {
  if (operationId !== undefined) throw new Refused("operation-id-unsupported", "this page has no writer supporting operation IDs");
}

/** Direct handlers and jobs-off processes discover ownership through the same registration. */
export async function initializePageWriter(db: Tx, slug?: string, probe: Tx = db): Promise<Registration | undefined> {
  if (!("begin" in db)) {
    await requireOrdinaryPages(probe, slug);
    return;
  }
  const existing = clients.get(db);
  if (!existing?.writer.managesAllReads && (existing || db !== sql)) await requireOrdinaryPages(probe, slug);
  // Old registrations have no independently verified admission inventory. Never
  // let one bypass discovery, including on caller-owned pools or with jobs off.
  if (!existing?.writer.managesAllReads && (slug === undefined || possibleTopicMember(slug))) {
    const [trace] = await probe`SELECT to_regnamespace('lor_topic_writer') IS NOT NULL AS installed,
      to_regnamespace('lor_topic_trial') IS NOT NULL AS trial,
      to_regclass('lor_topic_writer.admission') IS NOT NULL OR EXISTS (
        SELECT 1 FROM information_schema.columns WHERE table_schema='lor_topic_writer'
        AND table_name='control' AND column_name='admission_digest') AS expanded`;
    // Caller-owned disposable trial pools retain their prior registrations.
    if (existing && (trace?.expanded || (slug === undefined || slug.startsWith("topics/")) &&
      (trace?.installed || db === sql && trace?.trial && !existing.trial)) || db !== sql && trace?.expanded) {
      throw new Refused("installed-topic-serving-unavailable", "drain the old page registration and reopen the installed serving coordinator");
    }
  }
  if (existing || db !== sql) return existing;
  const { initializePageServing } = await import("./pageServing.js");
  const coordinator = await initializePageServing(probe);
  const registered = clients.get(db);
  if (coordinator && registered?.writer !== coordinator) {
    throw new Refused("installed-topic-serving-unavailable", "page serving closed during this request; keep your draft and reopen the page");
  }
  return registered;
}

/** Keep registration on its pool while discovery uses an already-held transaction. */
export async function selectedPageWriter(db: Sql, slug: string, probe: Tx = db, operation: "read" | "create" | "update" | "digest" = "read"): Promise<PageWriter | undefined> {
  return selectRegistered(db, await initializePageWriter(db, slug, probe), slug, probe, operation);
}

async function selectRegistered(db: Sql, entry: Registration | undefined, slug: string, probe: Tx,
  operation: "read" | "create" | "update" | "digest") {
  const registered = currentRegistration(db, entry);
  if (registered?.select) {
    const selected = await registered.select(slug, operation, probe);
    if (!selected) currentRegistration(db, entry);
    return selected ? registered : undefined;
  }
  return pageWriter(db, slug);
}

export interface EditingDestination { path: string; command: string }
const destinations = new WeakMap<Tx, (slug: string) => EditingDestination | null>();
/** Destinations live only for the verified transaction, never in configuration alone. */
export async function withEditingDestinations<T>(tx: Tx, resolve: (slug: string) => EditingDestination | null, reader: () => Promise<T>): Promise<T> {
  destinations.set(tx, resolve);
  try { return await reader(); } finally { destinations.delete(tx); }
}
export function pageDestination(tx: Tx, slug: string): EditingDestination | null {
  return destinations.get(tx)?.(slug) ?? null;
}

// A partial Notes view receives its omission predicate only inside the locked
// transaction. It never derives membership from a previous request's cache.
const omissions = new WeakMap<Tx, (slug: string) => boolean>();
export function pageOmitted(tx: Tx, slug: string): boolean { return omissions.get(tx)?.(slug) ?? false; }
interface OmissionGroups {
  topics: boolean;
  topicCandidates: boolean;
  dated: boolean;
  uncertainSubjects: boolean;
  exact?: string;
}
const omissionGroups = new WeakMap<Tx, OmissionGroups>();
export function pageOmissionGroups(tx: Tx) { return omissionGroups.get(tx)!; }
export async function withPageOmissions<T>(tx: Tx, omit: (slug: string) => boolean, groups: OmissionGroups, reader: () => Promise<T>): Promise<T> {
  omissions.set(tx, omit); omissionGroups.set(tx, groups);
  try { return await reader(); } finally { omissions.delete(tx); omissionGroups.delete(tx); }
}
