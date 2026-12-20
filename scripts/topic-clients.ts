// Explicit test-only adapter bootstrap. No normal server imports this module.
import type { Sql } from "../src/db/client.js";
import { registerPageWriter } from "../src/server/memory/client.js";
import { checkConnection, localDatabase } from "./page-archive.js";
import { TopicWriter, type TrialOptions } from "./topic-writer.js";

export async function installTopicClients(db: Sql, options: TrialOptions) {
  // No fault instrumentation from a client/server configuration.
  if (options.boundary) throw new Error("client bootstrap does not accept writer fault instrumentation");
  return bindTopicClients(db, await TopicWriter.open(options), options.databaseUrl);
}

/** Also used by deterministic integration tests with an instrumented writer. */
export async function bindTopicClients(db: Sql, writer: TopicWriter, databaseUrl: string) {
  try {
    const target = localDatabase(databaseUrl);
    if (process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1" || !target.database.endsWith("_test")) {
      throw new Error("client trial requires an explicit local test database and disabled jobs/env file");
    }
    await db.begin((tx) => checkConnection(tx, target));
    await writer.read((tx) => checkConnection(tx, target));
    const status = await writer.status();
    const detach = registerPageWriter(db, writer, status.members.map((p) => p.slug), { trial: true });
    return { writer, detach };
  } catch (err) { await writer.close(); throw err; }
}
