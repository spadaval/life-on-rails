// Explicit synthetic production-UI input. Does not serve, build or activate a real installation.
import { checkedDatabase, clean, fixture } from "../installed-topic-writer/fixture.js";
import { InstalledTopicWriter as Topic, TOPIC_CONFIRMATION } from "../../scripts/installed-topic-writer.js";
const url = process.env.LOR_TOPIC_SOURCE_URL!;
const db = await checkedDatabase(url);
try {
  await clean(db);
  const f = await fixture(db, url);
  const plan = await Topic.inspect(f.options);
  const topic = await Topic.activate(f.options, plan.members, plan.pin, TOPIC_CONFIRMATION);
  await topic.close(); await f.dated.close();
  console.log(JSON.stringify({ root: f.root, environment: {
    DATABASE_URL: url, LOR_ENV_FILE: "/dev/null", LOR_NO_JOBS: "1", LOR_TEST_SKIP_BOOT: "1",
    LOR_DATED_MODE: "git", LOR_DATED_REPOSITORY: f.options.repository, LOR_DATED_PREFIX: "Journal",
    LOR_TOPIC_MODE: "git", LOR_TOPIC_REPOSITORY: f.options.repository, LOR_TOPIC_PREFIX: "Wiki",
  }, pages: ["topics/airship", "topics/maps/harbor", "days/2026-12-01", "notes/control"], version: 4 }));
} finally { await db.end(); }
