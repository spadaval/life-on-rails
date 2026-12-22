import type postgres from "postgres";
import { Refused } from "../src/server/errors.js";

/** Temporary during lor-lg93. Refuse before degraded reads, raw SQL, job dispatch or
 * a partial backup. Either SQL witness is sufficient, even on a previously open pool. */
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

/** A linked publisher sets the existing transaction-local writing flag only
 * after verifying the active projection. Bare callers must refuse before a
 * stale-base error, duplicate result or dry run can include private content. */
export async function requireTextMutation(tx: postgres.TransactionSql | postgres.Sql) {
  const [own] = await tx`SELECT current_setting('lor_topic_writer.writing', true) = txid_current_if_assigned()::text AS verified`;
  if (!own?.verified) await refuseSubjectInstallation(tx);
}
