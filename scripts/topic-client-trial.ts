// Prepare ONLY fictional pages on the explicitly selected, pre-migrated test source.
// The caller keeps the disposable Git directory and baseline for inspection/recovery.
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createTrialRepository, TopicWriter } from "./topic-writer.js";
import { checkedDatabase, clean, fixture, group } from "../tests/topic-writer/client-fixture.js";

const url = process.env.LOR_TOPIC_SOURCE_URL ?? "";
if (process.env.DATABASE_URL !== url || process.env.LOR_TEST_DATABASE_URL !== url) throw new Error("explicit source URL required");
const db = await checkedDatabase(url);
try {
  if (process.argv[2] === "reverse") {
    const writer = await TopicWriter.open({ databaseUrl: url, repository: process.env.LOR_TOPIC_REPOSITORY ?? "" });
    try { await writer.reverse(); await writer.teardown(); console.log("Returned latest pages to the ordinary writer; Git retained."); }
    finally { await writer.close(); }
  } else if (process.argv[2] === undefined) {
    await clean(db); await fixture(db);
    const root = await mkdtemp(path.join(tmpdir(), "lor-topic-browser-"));
    const repository = path.join(root, "trial");
    await createTrialRepository(repository);
    const writer = await TopicWriter.enroll({ databaseUrl: url, repository }, group);
    try { console.log(JSON.stringify({ repository, baseline: (await writer.status()).baseline })); }
    finally { await writer.close(); }
  } else { throw new Error("usage: topic-client-trial.ts [reverse]"); }
} finally { await db.end(); }
