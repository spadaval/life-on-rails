// Shared fictional client-trial entry points. Never use an application's default connection.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import postgres from "postgres";
import { checkConnection, localDatabase } from "../../scripts/page-archive.js";
import { createTrialRepository, TopicWriter } from "../../scripts/topic-writer.js";
import { DatedWriter, DATED_CONFIRMATION, prepareDatedRepository } from "../../scripts/dated-writer.js";
import { createDatedFiles } from "../../scripts/dated-files.js";
import type { MixedPageTrialOptions } from "../../scripts/mixed-page-trial.js";

export const topicSlug = "topics/airship", daySlug = "days/2026-12-01";
export const topicId = "00000000-0000-4000-8000-000000000011", dayId = "00000000-0000-4000-8000-000000000012";
export const agent = { via: "agent" as const, sourceRef: "fictional-thread" };
export async function checkedDatabase(url: string) {
  const target = localDatabase(url);
  if (!target.database.endsWith("_test") || process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1" ||
    process.env.LOR_TEST_SKIP_BOOT !== "1" || target.host !== process.env.PGHOST ||
    process.env.DATABASE_URL !== url || process.env.LOR_TEST_DATABASE_URL !== url) throw Error("explicit disposable source required");
  const db = postgres({ ...target, max: 1, onnotice: () => {} });
  try { await db.begin(tx => checkConnection(tx, target)); return db; }
  catch (err) { await db.end(); throw err; }
}
export async function clean(db: postgres.Sql) {
  await db`DROP SCHEMA IF EXISTS lor_topic_trial CASCADE`;
  await db`DROP SCHEMA IF EXISTS lor_dated_writer CASCADE`;
  await db`TRUNCATE public.page, public.page_version`;
}
export async function fixture(db: postgres.Sql, databaseUrl: string, boundaries: {
  topic?: MixedPageTrialOptions["topic"]["boundary"]; dated?: MixedPageTrialOptions["dated"]["boundary"];
} = {}, explicitRoot?: string, rich = false) {
  const root = explicitRoot ?? await mkdtemp(path.join(tmpdir(), "lor-mixed-trial-"));
  const repository = path.join(root, "topic"), vault = path.join(root, "journal");
  await createTrialRepository(repository); await createTrialRepository(vault);
  await prepareDatedRepository(vault, "Journal", DATED_CONFIRMATION);
  for (const [id, slug] of [[topicId, topicSlug], [dayId, daySlug]]) {
    const body = `# Fictional ${slug} ☁\r\nSee [[notes/control]] [[${slug === topicSlug ? daySlug : topicSlug}]] [[notes/not-written]].\r\n` + (rich ? "Fictional 雪 café 🛤️\r\n".repeat(7000) : "");
    await db`INSERT INTO public.page (id, slug, title, body, head_version, created_at, updated_at)
      VALUES (${id!}, ${slug!}, ${slug!}, ${body}, 4, '2026-01-01T01:02:03.123456Z', '2026-01-02T04:05:06.654321Z')`;
    for (const version of [1, 4]) await db`INSERT INTO public.page_version (page_id, version, title, body, via, source_ref, note, created_at)
      VALUES (${id!}, ${version}, ${version === 4 ? slug! : 'An early fictional title'}, ${version === 4 ? body : 'Old fictional body.\r\n' + (rich ? 'Historical 雪\r\n'.repeat(11000) : '')},
        'agent', 'fictional-origin', '', '2026-01-02T04:05:06.654321Z')`;
  }
  const options: MixedPageTrialOptions = {
    topic: { databaseUrl, repository, boundary: boundaries.topic },
    dated: { databaseUrl, repository: vault, prefix: "Journal", files: createDatedFiles({ repository: vault, prefix: "Journal" }), boundary: boundaries.dated },
  };
  const topic = await TopicWriter.enroll(options.topic, [{ id: topicId, slug: topicSlug }]);
  try {
    const plan = await DatedWriter.inspect(options.dated);
    const dated = await DatedWriter.activate(options.dated, plan.members, plan.pin, DATED_CONFIRMATION);
    return { root, options, topic, dated, async close() { await topic.close(); await dated.close(); await rm(root, { recursive: true, force: true }); } };
  } catch (err) { await topic.close(); await rm(root, { recursive: true, force: true }); throw err; }
}
