// Explicit synthetic fixture only. Validate before importing any application module.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { checkedDatabase, clean, fixture, topicSlug, daySlug } from "./fixture.js";
const url = process.env.LOR_TOPIC_SOURCE_URL ?? "";
const [command, root, group, state] = process.argv.slice(2);
if (!root || !path.isAbsolute(root) || !root.startsWith("/tmp/lor-mixed-ui-") || path.normalize(root) !== root) throw Error("explicit /tmp/lor-mixed-ui-* root required");
const db = await checkedDatabase(url);
try {
  if (command === "prepare") {
    await mkdir(root, { mode: 0o700 });
    await clean(db);
    const f = await fixture(db, url, {}, root);
    try {
      await db`INSERT INTO page (id,slug,title,body,head_version) VALUES
        ('00000000-0000-4000-8000-000000000013','notes/control','Fictional control',${`# Fictional control\n\n[[${topicSlug}]] [[${daySlug}]] [[notes/not-written]]\n`},1)`;
      await db`INSERT INTO page_version (page_id,version,title,body,via) SELECT id,1,title,body,'seed' FROM page WHERE slug='notes/control'`;
      await writeFile(path.join(root, "fixture.json"), JSON.stringify({ url, topicSlug, daySlug }), { mode: 0o600 });
      console.log(JSON.stringify({ root, topic: f.options.topic.repository, dated: f.options.dated.repository, topicSlug, daySlug, port: 3985 }));
    } finally { await f.topic.close(); await f.dated.close(); }
  } else if (command === "outage" && ["topic", "journal"].includes(group!) && ["off", "on"].includes(state!)) {
    const marker = JSON.parse(await readFile(path.join(root, "fixture.json"), "utf8"));
    if (marker.url !== url) throw Error("fixture database differs");
    const repo = path.join(root, group!);
    await rename(state === "off" ? repo : repo + "-offline", state === "off" ? repo + "-offline" : repo);
    console.log(`${group} ${state}`);
  } else throw Error("usage: browser-fixture.ts prepare ROOT | outage ROOT topic|journal off|on");
} finally { await db.end(); }
