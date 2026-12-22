import type postgres from "postgres";
import { Refused } from "../src/server/errors.js";

/** Refuse unsupported raw SQL, older registrations, job dispatch and partial
 * backups, even if the installation changed on a previously open pool. */
export async function refuseSubjectInstallation(db: postgres.TransactionSql | postgres.Sql) {
  const [trace] = await db`SELECT to_regclass('lor_topic_writer.control') IS NOT NULL AS control,
    to_regclass('lor_topic_writer.admission') IS NOT NULL AS admission,
    EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('lor_topic_writer.control')
      AND attname = 'origin_database' AND NOT attisdropped) AS origin`;
  if (trace?.origin ||
    trace?.control && (await db`SELECT 1 FROM lor_topic_writer.control c WHERE to_jsonb(c)->>'format' = '4' LIMIT 1`).length ||
    trace?.admission && (await db`SELECT 1 FROM lor_topic_writer.admission a WHERE to_jsonb(a)->>'format' = '2'
      OR to_jsonb(a)#>>'{evidence,format}' = '2' OR to_jsonb(a)#>'{evidence,transitions}' IS NOT NULL LIMIT 1`).length) {
    throw new Refused("installed-topic-serving-unavailable", "subject notes require the matching release");
  }
}

// A transaction supplied by a standalone publisher has verified one
// group. Its callback can read those pages by slug, never the whole
// database or other subjects. The application coordinator supplies
// its own, possibly partial, read scope instead.
const verifiedPages = new WeakMap<postgres.TransactionSql, ReadonlySet<string>>();
export async function readPublishedPages<T>(tx: postgres.TransactionSql, pages: readonly { slug: string }[],
  read: (tx: postgres.TransactionSql) => Promise<T>) {
  verifiedPages.set(tx, new Set(pages.map(p => p.slug)));
  try { return await read(tx); } finally { verifiedPages.delete(tx); }
}
export function publishedPage(tx: postgres.TransactionSql, slug?: string) {
  return slug !== undefined && verifiedPages.get(tx)?.has(slug) === true;
}

/** A linked publisher sets the existing transaction-local writing flag only
 * after verifying the active projection. Bare callers must refuse before a
 * stale-base error, duplicate result or dry run can include private content. */
export async function requireTextMutation(tx: postgres.TransactionSql | postgres.Sql, dated: boolean) {
  const [own] = await tx`SELECT current_setting(${dated ? 'lor_dated_writer.writing' : 'lor_topic_writer.writing'}, true)
    = txid_current_if_assigned()::text AS verified`;
  if (!own?.verified) await refuseSubjectInstallation(tx);
}
