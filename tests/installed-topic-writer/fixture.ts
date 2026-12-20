// Reusable synthetic fixtures. Only these three pre-existing databases on the explicit socket can reset.
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import postgres from "postgres";
import { checkConnection, localDatabase, archiveGit as git } from "../../scripts/page-archive.js";
import { DatedWriter, prepareDatedRepository, DATED_CONFIRMATION } from "../../scripts/dated-writer.js";
import { createDatedFiles } from "../../scripts/dated-files.js";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION, type TopicOptions } from "../../scripts/installed-topic-writer.js";
const checked = new WeakSet<postgres.Sql>();
const names = new Set(["wiki_catalog_source_test", "wiki_catalog_recovery_test", "wiki_catalog_backup_test"]);
export async function checkedDatabase(url: string) {
  const target = localDatabase(url);
  if (!names.has(target.database) || target.host !== process.env.PGHOST || target.port !== 5432 ||
    process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1" || process.env.LOR_TEST_SKIP_BOOT !== "1" ||
    process.env.DATABASE_URL !== process.env.LOR_TEST_DATABASE_URL || process.env.DATABASE_URL !== process.env.LOR_TOPIC_SOURCE_URL) throw Error("explicit synthetic databases required");
  const db = postgres({ ...target, max: 1, onnotice: () => {} });
  try { await db.begin(tx => checkConnection(tx, target)); checked.add(db); return db; } catch (e) { await db.end(); throw e; }
}
export async function clean(db: postgres.Sql) {
  if (!checked.has(db)) throw Error("reset requires a checked synthetic handle");
  await db`DROP SCHEMA IF EXISTS lor_topic_writer CASCADE`;
  await db`DROP SCHEMA IF EXISTS lor_topic_trial CASCADE`;
  await db`DROP SCHEMA IF EXISTS lor_dated_writer CASCADE`;
  await db`TRUNCATE public.page, public.page_version`;
}
export const agent = { via: "agent" as const, sourceRef: "fictional" };
export const topicSlug = "topics/airship", nestedSlug = "topics/maps/harbor", daySlug = "days/2026-12-01";
export async function fixture(db: postgres.Sql, databaseUrl: string, rich = false) {
  if (!checked.has(db)) throw Error("checked synthetic handle required");
  const root = await mkdtemp(path.join(tmpdir(), "lor-installed-fiction-")), repository = path.join(root, "vault");
  await mkdir(repository); await git(null, ["init", "--template=", "--initial-branch=editor", repository]);
  await mkdir(path.join(repository, ".git/info"), { recursive: true });
  await writeFile(path.join(repository, ".git/info/exclude"), "# Existing local rule\n*.private\n/Wiki/topics/\n/Journal/days/\n/Journal/weeks/\n");
  for (const [n, slug] of [topicSlug, nestedSlug, daySlug, "notes/control"].entries()) {
    const id = `00000000-0000-4000-8000-${String(n + 11).padStart(12, "0")}`;
    const body = `# Fictional ${slug} ☁\r\nSee [[notes/control]].\r\n` + (rich && n === 0 ? "Fictional 雪 café 🛤️\r\n".repeat(7000) : "");
    await db`INSERT INTO public.page (id, slug, title, body, head_version, created_at, updated_at)
      VALUES (${id}, ${slug}, ${slug}, ${body}, 4, '2026-01-01T01:02:03.123456Z', '2026-01-02T04:05:06.654321Z')`;
    for (const version of [1, 4]) await db`INSERT INTO public.page_version (page_id, version, title, body, via, source_ref, note, created_at)
      VALUES (${id}, ${version}, ${version === 4 ? slug : 'Old fictional title'}, ${version === 4 ? body : 'Historical fictional body\r\n' + (rich && n === 0 ? 'Historical 雪\r\n'.repeat(11000) : '')},
        'agent', 'fictional-origin', '', '2026-01-02T04:05:06.654321Z')`;
  }
  await prepareDatedRepository(repository, "Journal", DATED_CONFIRMATION);
  const datedOptions = { databaseUrl, repository, prefix: "Journal", files: createDatedFiles({ repository, prefix: "Journal" }) };
  const plan = await DatedWriter.inspect(datedOptions), dated = await DatedWriter.activate(datedOptions, plan.members, plan.pin, DATED_CONFIRMATION);
  const options: TopicOptions = { databaseUrl, repository, prefix: "Wiki" };
  await Topic.prepare(options, TOPIC_CONFIRMATION);
  return { root, options, datedOptions, dated, async close() { await dated.close(); await rm(root, { force: true, recursive: true }); } };
}
