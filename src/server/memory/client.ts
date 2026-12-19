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
const clients = new WeakMap<Tx, Registration[]>();

/** Trusted rehearsal bootstrap only. The caller verifies the database and fixed membership. */
export function registerPageWriter(db: Sql, writer: PageWriter, slugs: readonly string[]): () => void {
  const group = new Set(slugs);
  const entries = clients.get(db) ?? [];
  if (entries.some((entry) => slugs.some((slug) => entry.slugs.has(slug)))) {
    throw new Refused("writer-already-selected", "a page already has a selected writer");
  }
  const entry = { writer, slugs: group };
  clients.set(db, [...entries, entry]);
  return () => { clients.set(db, (clients.get(db) ?? []).filter((value) => value !== entry)); };
}

export function pageWriter(db: Tx, slug: string): PageWriter | undefined {
  return clients.get(db)?.find((entry) => entry.slugs.has(slug))?.writer;
}

/** Hold freshness through the complete read, including raw SQL in composite readers.
 * Transaction handles aren't registered: inner helpers use the already-held gate.
 */
export function withPageRead<T>(db: Tx, reader: (tx: Tx) => Promise<T>, slug?: string): Promise<T> {
  const entries = (clients.get(db) ?? []).filter((entry) => slug === undefined || entry.slugs.has(slug));
  const next = (i: number, tx: Tx): Promise<T> => {
    const entry = entries[i];
    return entry ? entry.writer.read((fresh) => next(i + 1, fresh)) : reader(tx);
  };
  return next(0, db);
}

export function requireOperationWriter(operationId: string | undefined): void {
  if (operationId !== undefined) throw new Refused("operation-id-unsupported", "this page has no writer supporting operation IDs");
}
