// One publisher per pool. Serving configuration opens only an explicitly activated writer.
// Keep this independent of a writer implementation so dated files can use it too.
import { sql, type Sql, type Tx } from "../../db/client.js";
import { Refused } from "../errors.js";
import { env } from "../env.js";
import type { CreatePageInput, PageView, UpdatePageInput, UpdateResult } from "./pages.js";

export interface PageWriter {
  /** Only the explicit mixed coordinator can safely exclude frozen topic membership. */
  notesScope?: {
    topicSlugs: readonly string[];
    read<T>(reader: (tx: Tx) => Promise<T>, scope: { topics: boolean; dated: boolean }): Promise<T>;
  };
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
  const writer = slug === undefined ? clients.get(db)?.writer : pageWriter(db, slug);
  return writer ? writer.read(reader, slug) : reader(db);
}

export function requireOperationWriter(operationId: string | undefined): void {
  if (operationId !== undefined) throw new Refused("operation-id-unsupported", "this page has no writer supporting operation IDs");
}

/** Temporary installation safeguard. Installed serving replaces this refusal in lor-jly1.
 * Check before a dated registration can short-circuit discovery. Never return topic SQL text. */
async function refuseUnservedTopics(db: Tx, slug?: string): Promise<void> {
  if (db !== sql || (slug !== undefined && !slug.startsWith("topics/"))) return;
  const [trace] = await db`SELECT to_regnamespace('lor_topic_writer') IS NOT NULL AS installed,
    to_regnamespace('lor_topic_trial') IS NOT NULL AS trial`;
  if (!trace?.installed && (!trace?.trial || clients.get(db)?.trial)) return;
  if (trace.trial && !trace.installed) {
    try {
      const rows = await db`SELECT active FROM lor_topic_trial.control`;
      if (rows.length === 1 && rows[0]?.active === false) return;
    } catch { /* A damaged trial cannot grant SQL ownership. */ }
  }
  if (trace.installed && !trace.trial) {
    try {
      const rows = await db`SELECT format, active FROM lor_topic_writer.control`;
      if (rows.length === 1 && rows[0]?.format === 2 && rows[0]?.active === false) return;
    } catch { /* A partial restore cannot grant SQL ownership. */ }
  }
  throw new Refused("installed-topic-serving-unavailable", "topic pages are unavailable; keep your draft and ask the operator to complete setup");
}

/** Direct handlers and dev/jobs-off processes must use the same boundary as serving boot. */
export async function initializePageWriter(db: Tx, slug?: string): Promise<void> {
  await refuseUnservedTopics(db, slug);
  if (clients.has(db) || !("begin" in db)) return;
  if (slug !== undefined && !/^(days|weeks)\//.test(slug)) return;
  if (db === sql && (env.LOR_DATED_MODE || env.LOR_DATED_REPOSITORY || env.LOR_DATED_PREFIX)) {
    const { initializeDatedServing } = await import("./datedServing.js");
    await initializeDatedServing();
    return;
  }
  if (db !== sql) return;
  // A process which lost its settings must not advertise an unverified SQL
  // projection as current. No startup schema creation or cached negative result.
  const [schema] = await db`SELECT to_regclass('lor_dated_writer.control') IS NOT NULL AS present`;
  if (schema?.present) {
    const [control] = await db`SELECT active FROM lor_dated_writer.control`;
    if (control?.active) throw new Refused("topic-writer-unavailable", "dated pages require their configured Git writer");
  }
}

export async function selectedPageWriter(db: Sql, slug: string): Promise<PageWriter | undefined> {
  await initializePageWriter(db, slug);
  return pageWriter(db, slug);
}

/** A relative editing destination only; no vault contents or absolute paths in client responses. */
export function datedDestination(slug: string): string | null {
  const prefix = env.LOR_DATED_PREFIX;
  const relative = /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(prefix);
  return env.LOR_DATED_MODE === "git" && relative && /^(days|weeks)\//.test(slug) ? `${prefix}/${slug}.md` : null;
}
