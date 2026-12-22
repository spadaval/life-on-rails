// One publisher per pool. Serving configuration opens only an explicitly activated writer.
// Keep this independent of a writer implementation so dated files can use it too.
import { refuseSubjectInstallation } from "../../../scripts/subject-boundary.js";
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
  select?(slug: string, operation?: "read" | "create" | "update" | "digest", probe?: Tx): Promise<boolean>;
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
 * Transaction handles aren't registered: inner helpers use the already-held gate.
 */
export async function withPageRead<T>(db: Tx, reader: (tx: Tx) => Promise<T>, slug?: string): Promise<T> {
  const entry = await initializePageWriter(db, slug);
  const registered = currentRegistration(db, entry);
  const writer = slug === undefined || registered?.managesAllReads ? registered : pageWriter(db, slug);
  return writer ? writer.read(reader, slug) : reader(db);
}

export function requireOperationWriter(operationId: string | undefined): void {
  if (operationId !== undefined) throw new Refused("operation-id-unsupported", "this page has no writer supporting operation IDs");
}

/** Direct handlers and jobs-off processes discover ownership through the same registration. */
export async function initializePageWriter(db: Tx, slug?: string, probe: Tx = db): Promise<Registration | undefined> {
  await refuseSubjectInstallation(probe);
  if (!("begin" in db)) return;
  const existing = clients.get(db);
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
  const entry = await initializePageWriter(db, slug, probe);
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
const omissionGroups = new WeakMap<Tx, { topics: boolean; topicCandidates: boolean; dated: boolean }>();
export function pageOmissionGroups(tx: Tx) { return omissionGroups.get(tx)!; }
export async function withPageOmissions<T>(tx: Tx, omit: (slug: string) => boolean, groups: { topics: boolean; topicCandidates: boolean; dated: boolean }, reader: () => Promise<T>): Promise<T> {
  omissions.set(tx, omit); omissionGroups.set(tx, groups);
  try { return await reader(); } finally { omissions.delete(tx); omissionGroups.delete(tx); }
}
