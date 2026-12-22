import { localDatabase } from "../../scripts/page-archive.js";

// Both suites truncate their restore databases. Check every role before opening a pool.
function requireRole(raw: string, database: string, socket: string | undefined) {
  const target = localDatabase(raw);
  if (target.database !== database || target.host !== socket || target.port !== 5432)
    throw Error("separate source, recovery and backup test databases required");
}

export function requireRecoveryTargets(source: string, recovery: string, socket: string | undefined) {
  requireRole(source, "wiki_catalog_source_test", socket);
  requireRole(recovery, "wiki_catalog_recovery_test", socket);
}

export function requireBackupTargets(source: string, recovery: string, spare: string, socket: string | undefined) {
  requireRecoveryTargets(source, recovery, socket);
  requireRole(spare, "wiki_catalog_backup_test", socket);
}

// Migration 0005 uses BETWEEN twice. PG18 prints the month bounds as a nested
// AND on first dump, then flattens just that AND when it parses its own SQL.
// Accept only the two exact spellings. A changed bound, operator, column,
// constraint name or any other schema change must still stop journal repair.
const month = "(birthday_month >= 1) AND (birthday_month <= 12)";
const birthday = (bounds: string) =>
  "    CONSTRAINT entity_birthday_valid CHECK ((((birthday_month IS NULL) = (birthday_day IS NULL)) AND " +
  `((birthday_month IS NULL) OR (${bounds} AND ((birthday_day >= 1) AND (birthday_day <= 31)))))),`;

export function provisioningSchema(dump: string) {
  return dump.replace(/^\\(?:un)?restrict .*\n/gm, "")
    .replace("\n" + birthday(`(${month})`) + "\n", "\n" + birthday(month) + "\n");
}
