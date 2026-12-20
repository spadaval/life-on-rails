// Normal direct/jobs-off path in a new process, including an existing dated registration.
import { checkedDatabase } from "./fixture.js";
const db = await checkedDatabase(process.env.LOR_TOPIC_SOURCE_URL!); await db.end();
// Do not load any application settings or default pool until the disposable guard passes.
const { sql } = await import("../../src/db/client.js");
const { initializeDatedServing, closeDatedServing } = await import("../../src/server/memory/datedServing.js");
const { readPage, listPages } = await import("../../src/server/memory/pages.js");
const { getNotes } = await import("../../src/server/memory/notes.js");
const result: Record<string, string> = {};
try {
  if (process.env.LOR_DATED_MODE === "git") await initializeDatedServing();
  for (const [key, read] of Object.entries({ topic: () => readPage(sql, "topics/airship"), mixed: () => listPages(sql), notes: async () => {
      const notes = await getNotes(sql, { slug: "topics/airship", graph: true });
      if (notes.page || notes.pages.some(p => p.slug.startsWith("topics/")) || !notes.unavailableGroups.topicNamespace)
        throw Object.assign(Error("stale topic projection leaked"), { code: "stale-topic-leak" });
      return notes;
    },
    ordinary: () => readPage(sql, "notes/control"), journal: () => readPage(sql, "days/2026-12-01") })) {
    try { await read(); result[key] = "readable"; } catch (e) { result[key] = (e as { code: string }).code; }
  }
  console.log(JSON.stringify(result));
} finally { await closeDatedServing(); await sql.end(); }
