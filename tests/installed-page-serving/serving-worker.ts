// Fresh process on the explicitly assigned synthetic source, through normal application entry points.
import { sql } from "../../src/db/client.js";
import { boot } from "../../src/server/boot.js";
import { closePageServing } from "../../src/server/memory/pageServing.js";
import { readPage, updatePage } from "../../src/server/memory/pages.js";
import { getNotes } from "../../src/server/memory/notes.js";
if (process.env.DATABASE_URL !== process.env.LOR_TOPIC_SOURCE_URL || process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1") throw Error("synthetic source only");
try {
  if (process.argv[2] === "boot") { process.env.LOR_RUN_JOBS = "1"; boot(); await globalThis.__lorReady; }
  const results: Record<string, unknown> = {};
  for (const slug of ["topics/airship", "days/2026-12-01", "notes/control"]) {
    try {
      const page = await readPage(sql, slug);
      await updatePage(sql, { slug, base: page.head_version, body: page.body, via: "agent" });
      results[slug] = { version: page.version, body: page.body };
    } catch (e) { results[slug] = { code: (e as { code: string }).code }; }
  }
  const notes = await getNotes(sql, { slug: "notes/control", graph: true });
  const [traces] = await sql`SELECT to_regnamespace('lor_topic_writer') IS NOT NULL AS topics, to_regnamespace('lor_dated_writer') IS NOT NULL AS dated`;
  console.log(JSON.stringify({ results, slugs: notes.pages.map(p => p.slug), unavailable: notes.unavailableGroups, traces }));
} finally { await closePageServing(); await sql.end(); }
