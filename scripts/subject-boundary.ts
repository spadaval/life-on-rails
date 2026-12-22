import type postgres from "postgres";
import { parseDatabaseUrl } from "../src/db/connectionOptions.js";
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

type Member = { id: string; slug: string };
type Locations = { LOR_TOPIC_REPOSITORY?: string; LOR_DATED_REPOSITORY?: string };

/** Look beyond one locator. An older SQL control can still name a
 * previous checkout. The journal's local control must match its marker,
 * prefix and enrollment before it can locate independent topic evidence.
 * These claims never select a writer or advance either history. */
export async function otherTopicClaims(probe: postgres.Sql | postgres.TransactionSql, settings?: Locations,
  checked = new Set<string>()) {
  const members: Member[] = [];
  const [journal] = await probe`SELECT inet_server_addr() IS NULL AND
    to_regclass('lor_dated_writer.control') IS NOT NULL AS installed`;
  const controls = journal?.installed
    ? await probe`SELECT to_jsonb(c) AS control FROM lor_dated_writer.control c` : [];
  const c = controls.length === 1 ? controls[0]?.control : undefined;
  const fromJournal = c?.format === 1 && typeof c.repository === "string" && typeof c.baseline === "string"
    ? c.repository as string : undefined;
  const configured = new Set([settings?.LOR_TOPIC_REPOSITORY, settings?.LOR_DATED_REPOSITORY]);
  for (const repository of new Set([...configured, fromJournal])) {
    if (!repository || checked.has(repository)) continue;
    const { PageWriter } = await import("./page-writer-core.js");
    const tip = await PageWriter.topicRefClaims(repository, configured.has(repository) ? undefined : c).catch(() => null);
    if (tip) members.push(...tip.members);
  }
  return members;
}

export function extraClaims(found: readonly Member[], expected: readonly Member[]) {
  return found.some(page => !expected.some(row => row.id === page.id && row.slug === page.slug));
}

/** Old registrations and raw helpers have no verified omission scope.
 * An incomplete SQL inventory must not expose the stored head in a
 * stale-base error, duplicate suggestion or ordinary listing. */
export async function requireOrdinaryPages(tx: postgres.Sql | postgres.TransactionSql, slug?: string) {
  await refuseSubjectInstallation(tx);
  // These helpers also receive independent SQL pools. Use the same
  // database name as connect(), including URLs with application options.
  // The caller's own controls remain evidence regardless of settings.
  const [trace] = await tx`SELECT to_regclass('lor_topic_writer.member') IS NOT NULL AS installed,
    inet_server_addr() IS NULL AND to_regclass('lor_topic_writer.control') IS NOT NULL AS topic,
    current_database() AS database`;
  const configured = process.env.LOR_TOPIC_REPOSITORY || process.env.LOR_DATED_REPOSITORY;
  const local = configured && trace?.database === parseDatabaseUrl(process.env.DATABASE_URL ?? "postgres:///life_on_rails").database
    ? { LOR_TOPIC_REPOSITORY: process.env.LOR_TOPIC_REPOSITORY, LOR_DATED_REPOSITORY: process.env.LOR_DATED_REPOSITORY }
    : undefined;
  const claims = await otherTopicClaims(tx, local);
  if (trace?.topic) {
    const controls = await tx`SELECT to_jsonb(c) AS control FROM lor_topic_writer.control c`;
    const c = controls.length === 1 ? controls[0]?.control : undefined;
    if (typeof c?.repository === "string" && c.repository !== local?.LOR_TOPIC_REPOSITORY) {
      const { PageWriter } = await import("./page-writer-core.js");
      const tip = await PageWriter.topicRefClaims(c.repository).catch(() => null);
      if (tip && tip.installation === c.marker && tip.prefix === c.prefix) claims.push(...tip.members);
    }
  }
  if (!claims.length) return;
  const rows = trace?.installed ? await tx<Member[]>`SELECT id, slug FROM lor_topic_writer.member` : [];
  if (!extraClaims(claims, rows)) return;
  if (slug !== undefined) {
    const { possibleTopicMember } = await import("./topic-admission.js");
    if (!possibleTopicMember(slug)) {
      const [page] = await tx`SELECT id FROM public.page WHERE slug = ${slug}`;
      if (!claims.some(m => m.slug === slug || m.id === page?.id)) return;
    }
  }
  throw new Refused("topic-writer-unavailable", "The Git and SQL memberships differ. Ask the operator to check the page installation.");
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
export async function requireTextMutation(tx: postgres.TransactionSql | postgres.Sql, dated: boolean, slug?: string) {
  const [own] = await tx`SELECT current_setting(${dated ? 'lor_dated_writer.writing' : 'lor_topic_writer.writing'}, true)
    = txid_current_if_assigned()::text AS verified`;
  if (!own?.verified) await requireOrdinaryPages(tx, slug);
}
