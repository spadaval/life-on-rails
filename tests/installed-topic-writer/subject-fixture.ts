// Synthetic subject fixtures shared by the publisher, operational and recovery suites.
import { appendFile } from "node:fs/promises";
import type postgres from "postgres";
import { PageWriter } from "../../scripts/page-writer-core.js";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION, topicCoreOptions, type TopicOptions } from "../../scripts/installed-topic-writer.js";
import type { SubjectSelection } from "../../scripts/topic-admission.js";
import { createPage } from "../../src/server/memory/pages.js";
import { agent, clean, fixture } from "./fixture.js";

export function subjectCore(options: TopicOptions) {
  const core = topicCoreOptions(options);
  core.topic!.testSubjects = true;
  return core;
}
export const subjectIds = {
  person: "00000000-0000-4000-8000-000000001601",
  org: "00000000-0000-4000-8000-000000001602",
  project: "00000000-0000-4000-8000-000000001603",
  other: "00000000-0000-4000-8000-000000001604",
};
export const subjectSlugs = { person: "people/pilot", org: "people/shipyard", project: "projects/ferry" };
export const creation = "2026-02-01T13:03:02.123456Z";
export async function seedSubjectNotes(db: postgres.Sql) {
  const additions: SubjectSelection[] = [];
  for (const kind of ["person", "org", "project"] as const) {
    const label = "Fictional " + kind, id = subjectIds[kind], slug = subjectSlugs[kind];
    const subject = kind === "project"
      ? { table: "intent" as const, id, kind, createdAt: creation }
      : { table: "entity" as const, id, kind, createdAt: creation };
    if (kind === "project") {
      await db`INSERT INTO intent(id,type,title,created_at) VALUES (${id}, 'project', ${label}, ${db.typed(creation,25)}::timestamptz)`;
    } else {
      await db`INSERT INTO entity(id,kind,name,created_at) VALUES (${id}, ${kind}, ${label}, ${db.typed(creation,25)}::timestamptz)`;
    }
    await createPage(db, { slug, title: label, body: "First edition ☁\r\n", ...agent,
      ...(kind === "project" ? { intentId: id } : { entityId: id }) });
    const [page] = await db<{ id: string }[]>`UPDATE page SET head_version = 4, body = 'Second', updated_at = '2026-02-02T12:00:01.987654Z' WHERE slug = ${slug} RETURNING id`;
    await db`INSERT INTO page_version(page_id,version,title,body,via,source_ref,note,created_at)
      SELECT id,4,title,body,'agent','fiction','',updated_at FROM page WHERE id = ${page!.id}`;
    additions.push({ id: page!.id, slug, subject, label, purpose: "subject-note" });
  }
  await db`INSERT INTO entity(id,kind,name) VALUES (${subjectIds.other}, 'person', 'Fictional keeper')`;
  return additions;
}

export async function subjectFixture(db: postgres.Sql, databaseUrl: string) {
  await clean(db);
  const f = await fixture(db, databaseUrl);
  const inspect = await Topic.inspect(f.options);
  const legacy = await Topic.activate(f.options, inspect.members, inspect.pin, TOPIC_CONFIRMATION);
  await appendFile(f.options.repository + "/.git/info/exclude", "/Wiki/authored/\n");
  const additions = await seedSubjectNotes(db);
  const core = subjectCore(f.options);
  const inspectSubjects = (operation = "admit-subjects", rows = additions) => PageWriter.inspectSubjectAdmission(core, rows, operation);
  async function close() {
    await legacy.close();
    await f.close();
    await clean(db);
    await db`DELETE FROM entity WHERE id IN ${db(Object.values(subjectIds))}`;
    await db`DELETE FROM intent WHERE id = ${subjectIds.project}`;
  }
  return { ...f, core, legacy, additions, inspectSubjects, close };
}

export type SubjectFixture = Awaited<ReturnType<typeof subjectFixture>>;
export function subjectSettings(f: SubjectFixture) {
  const { databaseUrl, repository, prefix } = f.options;
  return {
    DATABASE_URL: databaseUrl, LOR_TOPIC_MODE: "git", LOR_TOPIC_REPOSITORY: repository,
    LOR_TOPIC_PREFIX: prefix, LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: repository, LOR_DATED_PREFIX: "Journal",
  };
}

/** Install an independently eligible page on the other side of a merge.
 * Call before reserving so either page can remain an ordinary SQL sibling. */
export async function secondContactPage(db: postgres.Sql): Promise<SubjectSelection> {
  const slug = "people/keeper", id = subjectIds.other, label = "Fictional keeper";
  await db`UPDATE entity SET created_at = ${db.typed(creation,25)}::timestamptz WHERE id = ${id}`;
  await createPage(db, { slug, entityId: id, title: label, body: "Keep this version", ...agent });
  const [page] = await db`SELECT id FROM page WHERE slug = ${slug}`;
  return { slug, label, id: page!.id, purpose: "subject-note",
    subject: { table: "entity", id, kind: "person", createdAt: creation } };
}
