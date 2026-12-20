import postgres from "postgres";
import type { Sql } from "../../src/db/client.js";
import { checkConnection, localDatabase } from "../../scripts/page-archive.js";

export const topic = "topics/airship";
export const topicId = "00000000-0000-4000-8000-000000000011";
export const group = [{ id: topicId, slug: topic }];
export const original = "# Airship ☁\n\nSee [[notes/outside|the map]].\n\nFictional lift.[^lift]\n\n[^lift]: thread:fictional-origin\n";
export const agent = { via: "agent" as const, sourceRef: "fictional-thread" };
export async function checkedDatabase(url: string): Promise<Sql> {
  const target = localDatabase(url);
  if (!target.database.endsWith("_test") || process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1") throw new Error("isolated *_test database required");
  const db = postgres({ ...target, max: 1, onnotice: () => {} });
  try { await db.begin((tx) => checkConnection(tx, target)); return db; }
  catch (err) { await db.end(); throw err; }
}
export async function clean(db: Sql) {
  const targets = [process.env.LOR_TOPIC_SOURCE_URL ?? "", process.env.LOR_TOPIC_TARGET_URL ?? ""].map(localDatabase);
  if (process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1" ||
    targets.some(t => !t.database.endsWith("_test") || t.host !== process.env.PGHOST)) throw Error("explicit synthetic source/target required before reset");
  await db.begin(async tx => {
    const [actual] = await tx`SELECT current_database() AS name`;
    const target = targets.find(t => t.database === actual?.name);
    if (!target) throw Error("reset handle is outside the synthetic source/target pair");
    await checkConnection(tx, target);
    await tx`DROP SCHEMA IF EXISTS lor_topic_trial CASCADE`;
    // Searches include non-page rows. Clear every synthetic public table so prior
    // archive/memory fixtures cannot turn a singleton assertion into a fuzzy match.
    const tables = await tx<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
    if (tables.length) await tx.unsafe(`TRUNCATE ${tables.map(t => `public."${t.tablename.replaceAll('"', '""')}"`).join(", ")} CASCADE`);
  });
}

export async function fixture(db: Sql, includeTopic = true) {
  const rows = [
    ...(includeTopic ? [[topicId, topic, "Airship", original, 4] as const] : []),
    ["00000000-0000-4000-8000-000000000013", "notes/outside", "Map", "The map links to [[topics/airship|airship]].\n", 1] as const,
  ];
  for (const [id, slug, title, body, head] of rows) {
    await db`INSERT INTO page (id, slug, title, body, head_version, created_at, updated_at)
      VALUES (${id}, ${slug}, ${title}, ${body}, ${head}, '2026-01-01T01:02:03.123456Z', '2026-01-02T04:05:06.654321Z')`;
    await db`INSERT INTO page_version (page_id, version, title, body, via, source_ref, note, created_at)
      VALUES (${id}, ${head}, ${title}, ${body}, 'agent', 'fictional-origin', '', '2026-01-02T04:05:06.654321Z')`;
    if (head === 4) await db`INSERT INTO page_version (page_id, version, title, body, via, source_ref, note, created_at)
      VALUES (${id}, 1, 'Early airship', 'Old fictional airship.\r\n', 'seed', null, null, '2026-01-01T01:02:03.123456Z')`;
  }
}
