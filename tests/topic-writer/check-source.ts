import postgres from "postgres";
import { checkConnection, localDatabase, readSnapshot } from "../../scripts/page-archive.js";

// Verify the explicit rehearsal destination before the shared fixture can clear tables.
export default async function setup() {
  const source = process.env.LOR_TOPIC_SOURCE_URL ?? "";
  const opts = localDatabase(source);
  if (!opts.database.endsWith("_test") || process.env.LOR_TEST_DATABASE_URL !== source ||
      process.env.DATABASE_URL !== source || process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1") {
    throw new Error("the memory trial requires the explicit pre-migrated rehearsal source and disabled jobs/env file");
  }
  const db = postgres({ ...opts, max: 1, onnotice: () => {} });
  try { await db.begin(async (tx) => { await checkConnection(tx, opts); await readSnapshot(tx); }); }
  finally { await db.end(); }
}
