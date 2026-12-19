// Fresh OS process used only by the fictional rehearsal. No service or app server.
import postgres from "postgres";
import { localDatabase } from "../../scripts/page-archive.js";
import { TopicWriter } from "../../scripts/topic-writer.js";

const databaseUrl = process.env.LOR_TOPIC_SOURCE_URL!;
const mode = process.argv[2];
if (mode === "raw") {
  const db = postgres({ ...localDatabase(databaseUrl), max: 1, onnotice: () => {} });
  const errors = [];
  for (const query of [
    "UPDATE public.page SET body = 'bypass' WHERE slug = 'topics/airship'",
    "UPDATE public.page SET in_digest = true WHERE slug = 'topics/airship'",
    "UPDATE public.page SET entity_id = '00000000-0000-4000-8000-000000000099' WHERE slug = 'topics/airship'",
    "UPDATE public.page SET slug = 'topics/moved' WHERE slug = 'topics/airship'",
    "DELETE FROM public.page_version WHERE page_id = '00000000-0000-4000-8000-000000000011'",
    "DELETE FROM public.page WHERE slug = 'topics/airship'",
    "UPDATE public.page_version SET page_id = '00000000-0000-4000-8000-000000000013' WHERE page_id = '00000000-0000-4000-8000-000000000011'",
    "UPDATE public.page SET id = '00000000-0000-4000-8000-000000000099' WHERE slug = 'topics/airship'",
    "INSERT INTO public.page_version (page_id, version, title, body, via) VALUES ('00000000-0000-4000-8000-000000000011', 99, 'Bypass', 'Fictional bypass', 'agent')",
    "TRUNCATE public.page, public.page_version",
  ]) {
    try { await db.unsafe(query); errors.push("bypassed"); } catch (err) { errors.push((err as { code: string }).code); }
  }
  await db.end();
  process.send?.(errors);
} else {
  let armed = mode === "enroll";
  const options = { databaseUrl, repository: process.env.LOR_TOPIC_REPOSITORY!, boundary: async (point: string) => {
    if (armed && point === process.env.LOR_TOPIC_KILL_AT) {
      process.send?.({ point });
      await new Promise(() => {});
    }
  } };
  const writer = mode === "enroll"
    ? await TopicWriter.enroll(options, JSON.parse(process.env.LOR_TOPIC_INPUT!))
    : await TopicWriter.open(options);
  armed = true;
  try {
    const result = mode === "enroll" ? await writer.status()
      : await writer.update(JSON.parse(process.env.LOR_TOPIC_INPUT!), process.env.LOR_TOPIC_OPERATION);
    process.send?.({ result });
  } finally { await writer.close(); }
}
process.disconnect?.();
