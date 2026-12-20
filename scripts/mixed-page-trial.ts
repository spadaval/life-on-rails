// Explicit disposable bootstrap. Ordinary serving boot never imports this module.
import type { Sql, Tx } from "../src/db/client.js";
import { Refused } from "../src/server/errors.js";
import type { PageWriter as ClientWriter } from "../src/server/memory/client.js";
import { localDatabase } from "./page-archive.js";
import { PageWriter, type TrialOptions } from "./page-writer-core.js";
import { validDatedSlug, type DatedOptions } from "./dated-writer.js";

export interface MixedPageTrialOptions { topic: TrialOptions; dated: DatedOptions }

/** Caller enrolls both installations first. Owns only its handles and registration, never the pool. */
export async function installMixedPageTrial(db: Sql, options: MixedPageTrialOptions) {
  // Refuse before loading the application's env or default pool.
  const targets = [options.topic.databaseUrl, options.dated.databaseUrl, process.env.DATABASE_URL ?? ""].map(localDatabase);
  if (process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1" || process.env.LOR_TEST_SKIP_BOOT !== "1" ||
    process.env.LOR_TEST_DATABASE_URL !== process.env.DATABASE_URL ||
    targets.some(t => !t.database.endsWith("_test"))) throw new Refused("topic-writer-unavailable", "explicit disposable mixed trial required");
  const { registerPageWriter, requirePageWriterUnselected } = await import("../src/server/memory/client.js");
  requirePageWriterUnselected(db);
  const { prefix, files, ...dated } = options.dated;
  const core = await PageWriter.mixedTrial(db, options.topic, { ...dated, dated: { prefix, files } });
  const topics = new Set(core.topicSlugs);
  const owns = (slug: string) => topics.has(slug) || validDatedSlug(slug);
  const writer = {
    notesScope: { topicSlugs: core.topicSlugs, read: core.readScoped },
    read<T>(reader: (tx: Tx) => Promise<T>, slug?: string): Promise<T> {
      if (slug === undefined) return core.readScoped(reader, { topics: true, dated: true });
      if (topics.has(slug)) return core.readScoped(reader, { topics: true, dated: false });
      if (validDatedSlug(slug)) return core.readScoped(reader, { topics: false, dated: true });
      return core.readScoped(reader, { topics: false, dated: false });
    },
    /** Trusted callers must exclude every unselected group from ALL returned/derived data. */
    readScoped: core.readScoped,
    async update(input, operationId?: string) {
      core.requireOpen();
      if (topics.has(input.slug)) return core.topic.update(input, operationId);
      if (validDatedSlug(input.slug)) return core.dated.update(input, operationId);
      throw new Refused("topic-writer-unavailable", "page is not owned by this trial");
    },
    async create(input, operationId?: string) {
      core.requireOpen();
      if (validDatedSlug(input.slug)) return core.dated.create(input, operationId);
      if (topics.has(input.slug)) throw new Refused("page-exists", `that slug is taken: update ${input.slug} instead`, { existing: input.slug });
      throw new Refused("topic-writer-unavailable", "new topics use the ordinary SQL writer");
    },
  } satisfies ClientWriter & { readScoped: typeof core.readScoped };
  try {
    const detach = registerPageWriter(db, writer, owns, { trial: true });
    return { writer, topicSlugs: core.topicSlugs, detach, async close() { detach(); await core.close(); } };
  } catch (err) { await core.close(); throw err; }
}
