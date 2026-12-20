// Synthetic input for either a local dev browser or the release owner's built app.
import { appendFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { checkedDatabase, clean, fixture, agent, topicSlug, daySlug } from "../installed-topic-writer/fixture.js";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION, ADMISSION_CONFIRMATION } from "../../scripts/installed-topic-writer.js";
export async function admissionBrowserFixture() {
  const url = process.env.LOR_TOPIC_SOURCE_URL!;
  const db = await checkedDatabase(url);
  try {
    await clean(db);
    const f = await fixture(db, url);
    const plan = await Topic.inspect(f.options), topic = await Topic.activate(f.options, plan.members, plan.pin, TOPIC_CONFIRMATION);
    try {
      const { createPage, updatePage } = await import("../../src/server/memory/pages.js");
      const members = ["drafts/walks/coast", "projects/observatory"], neighbor = "projects/neighbor";
      for (const slug of [...members, neighbor]) {
        const body = `# Fictional ${slug}\n\nLeft open\n\nRight open 雪\n`;
        await createPage(db, { slug, title: slug, body, ...agent });
        await updatePage(db, { slug, base: 1, append: `[[${members[1]}]] [[${topicSlug}]] [[${daySlug}]] [[projects/not-written]]\n`, ...agent });
      }
      await appendFile(path.join(f.options.repository, ".git/info/exclude"), "/Wiki/authored/\n");
      const rows = await db<{id:string;slug:string}[]>`SELECT id,slug FROM page WHERE slug IN ${db(members)} ORDER BY slug COLLATE "C"`;
      const approval = await Topic.inspectAdmission(f.options, rows.map(p => ({...p,purpose:"authored-note"})), "browser-additions");
      await Topic.approveAdmission(f.options, approval, ADMISSION_CONFIRMATION);
      return { root:f.root, environment: { DATABASE_URL:url,LOR_ENV_FILE:"/dev/null",LOR_NO_JOBS:"1",LOR_TEST_SKIP_BOOT:"1",
        LOR_DATED_MODE:"git",LOR_DATED_REPOSITORY:f.options.repository,LOR_DATED_PREFIX:"Journal",
        LOR_TOPIC_MODE:"git",LOR_TOPIC_REPOSITORY:f.options.repository,LOR_TOPIC_PREFIX:"Wiki" },
        members, neighbor, day:daySlug, topic:topicSlug, versions:{ added:2, original:4 }, close:f.close };
    } finally { await topic.close(); await f.dated.close(); }
  } finally { await db.end(); }
}
if (import.meta.url === pathToFileURL(process.argv[1]!).href) {
  const {close,...result}=await admissionBrowserFixture(); console.log(JSON.stringify(result));
}
