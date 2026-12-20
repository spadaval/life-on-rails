import { localDatabase } from "../../scripts/page-archive.js";

// This trial empties every user table in the two destinations. An
// allowlist alone lets the source's URL be reused as a destination.
export function requireBackupTargets(source: string, recovery: string, spare: string, socket: string | undefined) {
  const roles = ["wiki_catalog_source_test", "wiki_catalog_recovery_test", "wiki_catalog_backup_test"];
  for (const [i, raw] of [source, recovery, spare].entries()) {
    const target = localDatabase(raw);
    if (target.database !== roles[i] || target.host !== socket || target.port !== 5432)
      throw Error("separate source, recovery and backup test databases required");
  }
}
