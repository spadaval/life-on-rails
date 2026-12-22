// Synthetic input for either a local dev browser or the release owner's built app.
import { appendFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { checkedDatabase, clean, fixture, agent, topicSlug, daySlug } from "../installed-topic-writer/fixture.js";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION, ADMISSION_CONFIRMATION } from "../../scripts/installed-topic-writer.js";
import { creation, subjectCore } from "../installed-topic-writer/subject-fixture.js";
import { PageWriter } from "../../scripts/page-writer-core.js";
import { SUBJECT_CONFIRMATION, type SubjectSelection } from "../../scripts/topic-admission.js";

export async function admissionBrowserFixture(linked = false) {
  const url = process.env.LOR_TOPIC_SOURCE_URL!;
  const db = await checkedDatabase(url);
  try {
    await clean(db);
    const f = await fixture(db, url);
    const plan = await Topic.inspect(f.options), topic = await Topic.activate(f.options, plan.members, plan.pin, TOPIC_CONFIRMATION);
    try {
      const { createPage, updatePage } = await import("../../src/server/memory/pages.js");
      const members = ["drafts/walks/coast", "projects/observatory"], neighbor = "projects/neighbor";
      // Keep the same file destinations and editor cases across both installations.
      const links = new Map<string, Pick<SubjectSelection, "subject" | "label">>();
      if (linked) {
        const [person] = await db`INSERT INTO entity(id,kind,name,created_at)
          VALUES (gen_random_uuid(),'person','Fictional walker',${db.typed(creation,25)}::timestamptz) RETURNING id,name`;
        const [project] = await db`INSERT INTO intent(id,type,title,status,created_at)
          VALUES (gen_random_uuid(),'project','Fictional observatory','active',${db.typed(creation,25)}::timestamptz) RETURNING id,title`;
        links.set(members[0]!, { label: person!.name, subject: { table: "entity", kind: "person", id: person!.id, createdAt: creation } });
        links.set(members[1]!, { label: project!.title, subject: { table: "intent", kind: "project", id: project!.id, createdAt: creation } });
      }
      const person = links.get(members[0]!)?.subject.id;
      const project = links.get(members[1]!)?.subject.id;
      const friend = linked ? (await db`INSERT INTO entity (id,kind,name)
        VALUES (gen_random_uuid(),'person','Fictional navigator') RETURNING id`)[0]!.id as string : undefined;
      const recordDate = "2020-02-15";
      const reference = `[[${members[1]}|Ferry plan]] and [[notes/control|Harbor facts]]`;
      if (linked) await f.dated.create({ slug: "days/" + recordDate, title: "Previous day",
        body: "Remember the crossing. " + reference, ...agent }, "earlier-linked-day");
      for (const slug of [...members, neighbor]) {
        const body = `# Fictional ${slug}\n\nLeft open\n\nRight open 雪\n`;
        await createPage(db, { slug, title: slug, body: slug === neighbor && linked ? body + reference + "\n" : body, ...agent,
          entityId: slug === members[0] ? person : slug === neighbor ? friend : undefined, intentId: slug === members[1] ? project : undefined });
        await updatePage(db, { slug, base: 1, append: `[[${members[1]}]] [[${topicSlug}]] [[${daySlug}]] [[projects/not-written]]\n`, ...agent });
      }
      await appendFile(path.join(f.options.repository, ".git/info/exclude"), "/Wiki/authored/\n");
      const rows = await db<{id:string;slug:string}[]>`SELECT id,slug FROM page WHERE slug IN ${db(members)} ORDER BY slug COLLATE "C"`;
      if (linked) {
        const opts = subjectCore(f.options);
        const selection = rows.map(p => ({ ...p, ...links.get(p.slug)!, purpose: "subject-note" as const }));
        const approval = await PageWriter.inspectSubjectAdmission(opts, selection, "browser-links");
        await PageWriter.approveAdmission(opts, approval, SUBJECT_CONFIRMATION);
      } else {
        const approval = await Topic.inspectAdmission(f.options, rows.map(p => ({...p,purpose:"authored-note"})), "browser-additions");
        await Topic.approveAdmission(f.options, approval, ADMISSION_CONFIRMATION);
      }
      return { root:f.root, environment: { DATABASE_URL:url,LOR_ENV_FILE:"/dev/null",LOR_NO_JOBS:"1",LOR_TEST_SKIP_BOOT:"1",
        LOR_DATED_MODE:"git",LOR_DATED_REPOSITORY:f.options.repository,LOR_DATED_PREFIX:"Journal",
        LOR_TOPIC_MODE:"git",LOR_TOPIC_REPOSITORY:f.options.repository,LOR_TOPIC_PREFIX:"Wiki" },
        members, neighbor, ...(linked ? { person, project, friend, recordDate } : {}), day:daySlug, topic:topicSlug, versions:{ added:2, original:4 }, close:f.close };
    } finally { await topic.close(); await f.dated.close(); }
  } finally { await db.end(); }
}
if (import.meta.url === pathToFileURL(process.argv[1]!).href) {
  const {close,...result}=await admissionBrowserFixture(); console.log(JSON.stringify(result));
}
