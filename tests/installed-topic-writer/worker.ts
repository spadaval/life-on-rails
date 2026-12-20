import { checkedDatabase } from "./fixture.js";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION } from "../../scripts/installed-topic-writer.js";
import { writeFile } from "node:fs/promises";
import path from "node:path";
const db = await checkedDatabase(process.env.LOR_TOPIC_SOURCE_URL!); await db.end();
let armed = process.env.LOR_INSTALLED_MODE === "activate";
const boundary = async (point: string) => {
  if (armed && point === process.env.LOR_INSTALLED_POINT) {
    if (process.env.LOR_INSTALLED_RACE === "1") await writeFile(path.join(process.env.LOR_INSTALLED_REPOSITORY!, "Wiki/topics/airship.md"), "Raced external draft 雪\r\n");
    process.send?.({ point }); await new Promise(() => {});
  }
};
const options = { databaseUrl: process.env.LOR_TOPIC_SOURCE_URL!, repository: process.env.LOR_INSTALLED_REPOSITORY!, prefix: "Wiki", boundary, fileBoundary: boundary };
const plan = armed ? await Topic.inspect(options) : null;
const writer = plan ? await Topic.activate(options, plan.members, plan.pin, TOPIC_CONFIRMATION) : await Topic.open(options);
armed = true;
try { if (!plan) await writer.update({ slug: "topics/airship", base: 4, body: "Interrupted published edit 雪\r\n", via: "agent", sourceRef: "fictional" }, "interrupted-save"); }
finally { await writer.close(); }
process.disconnect?.();
