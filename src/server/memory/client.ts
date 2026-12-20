// One publisher per pool. Serving configuration opens only an explicitly activated writer.
// Keep this independent of a writer implementation so dated files can use it too.
import { sql, type Sql, type Tx } from "../../db/client.js";
import { refuseTopicExtension, possibleTopicMember } from "../../../scripts/topic-admission.js";
import { Refused } from "../errors.js";
import type { CreatePageInput, PageView, UpdatePageInput, UpdateResult } from "./pages.js";

export interface PageWriter {
  /** Only the explicit mixed coordinator can safely exclude frozen topic membership. */
  notesScope?: {
    topicSlugs: readonly string[];
    topicNamespace?: boolean;
    read<T>(reader: (tx: Tx) => Promise<T>, scope: { topics: boolean; dated: boolean }): Promise<T>;
  };
  managesAllReads?: boolean;
  select?(slug: string): Promise<boolean>;
  read<T>(reader: (tx: Tx) => Promise<T>, slug?: string): Promise<T>;
  create?(input: CreatePageInput, operationId?: string): Promise<PageView & { warnings: string[] }>;
  update(input: UpdatePageInput, operationId?: string): Promise<UpdateResult>;
}
interface Registration { writer: PageWriter; owns: (slug: string) => boolean; trial: boolean }
const clients = new WeakMap<Tx, Registration>();

export function notesReadScope(db: Tx): PageWriter["notesScope"] {
  return clients.get(db)?.writer.notesScope;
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

/** Hold freshness through the complete read, including raw SQL in composite readers.
 * Transaction handles aren't registered: inner helpers use the already-held gate.
 */
export async function withPageRead<T>(db: Tx, reader: (tx: Tx) => Promise<T>, slug?: string): Promise<T> {
  await initializePageWriter(db, slug);
  const registered = clients.get(db)?.writer;
  const writer = slug === undefined || registered?.managesAllReads ? registered : pageWriter(db, slug);
  return writer ? writer.read(reader, slug) : reader(db);
}

export function requireOperationWriter(operationId: string | undefined): void {
  if (operationId !== undefined) throw new Refused("operation-id-unsupported", "this page has no writer supporting operation IDs");
}

/** Direct handlers and jobs-off processes discover ownership through the same registration. */
export async function initializePageWriter(db: Tx, slug?: string, probe: Tx = db): Promise<void> {
  if (!("begin" in db)) return;
  // Temporary rollout gate also covers old registrations and jobs-off/custom pools.
  if (slug === undefined || possibleTopicMember(slug)) await (db as Sql).begin(async tx => {
    // A disposable trial can hold its own lock while an unrelated SQL note
    // is read. Only an installed namespace can contain an admission; do not
    // make that earlier path acquire an installed publisher lock.
    const [trace] = await tx`SELECT to_regnamespace('lor_topic_writer') IS NOT NULL AS installed`;
    if (!trace?.installed) return;
    await tx`SELECT pg_advisory_xact_lock(190027,1)`;
    await refuseTopicExtension(tx);
  });
  if (db !== sql) return;
  const existing = clients.get(db);
  if (existing) {
    if (!existing.writer.managesAllReads && (slug === undefined || slug.startsWith("topics/"))) {
      const [trace] = await probe`SELECT to_regnamespace('lor_topic_writer') IS NOT NULL AS installed,
        to_regnamespace('lor_topic_trial') IS NOT NULL AS trial`;
      if (trace?.installed || trace?.trial && !existing.trial) {
        throw new Refused("installed-topic-serving-unavailable", "drain the old page registration and reopen the installed serving coordinator");
      }
    }
    return;
  }
  const { initializePageServing } = await import("./pageServing.js");
  await initializePageServing(probe);
}

/** Keep registration on its pool while discovery uses an already-held transaction. */
export async function selectedPageWriter(db: Sql, slug: string, probe: Tx = db): Promise<PageWriter | undefined> {
  await initializePageWriter(db, slug, probe);
  const registered = clients.get(db)?.writer;
  if (registered?.select) return await registered.select(slug) ? registered : undefined;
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
