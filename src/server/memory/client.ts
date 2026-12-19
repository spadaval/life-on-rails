// Explicit client routing for disposable rehearsals. Normal startup registers nothing.
// Keep this independent of a writer implementation so dated files can use it too.
import type { Sql, Tx } from "../../db/client.js";
import { Refused } from "../errors.js";
import type { UpdatePageInput, UpdateResult } from "./pages.js";

export interface PageWriter {
  read<T>(reader: (tx: Tx) => Promise<T>): Promise<T>;
  update(input: UpdatePageInput, operationId?: string): Promise<UpdateResult>;
}
interface Registration { writer: PageWriter; slugs: ReadonlySet<string> }
const clients = new WeakMap<Tx, Registration>();

/** Trusted rehearsal bootstrap only. The caller verifies the database and fixed membership. */
export function registerPageWriter(db: Sql, writer: PageWriter, slugs: readonly string[]): () => void {
  // Each writer reconciles in its own transaction. A query on a second
  // connection cannot see the first writer's still-uncommitted changes.
  if (clients.has(db)) throw new Refused("writer-already-selected", "this pool already has a page writer");
  const entry = { writer, slugs: new Set(slugs) };
  clients.set(db, entry);
  return () => { if (clients.get(db) === entry) clients.delete(db); };
}

export function pageWriter(db: Tx, slug: string): PageWriter | undefined {
  const entry = clients.get(db);
  return entry?.slugs.has(slug) ? entry.writer : undefined;
}

/** Hold freshness through the complete read, including raw SQL in composite readers.
 * Transaction handles aren't registered: inner helpers use the already-held gate.
 */
export function withPageRead<T>(db: Tx, reader: (tx: Tx) => Promise<T>, slug?: string): Promise<T> {
  const writer = slug === undefined ? clients.get(db)?.writer : pageWriter(db, slug);
  return writer ? writer.read(reader) : reader(db);
}

export function requireOperationWriter(operationId: string | undefined): void {
  if (operationId !== undefined) throw new Refused("operation-id-unsupported", "this page has no writer supporting operation IDs");
}
