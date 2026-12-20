// Fresh local process, fictional repositories and disposable DB only. No service or jobs.
import { installMixedPageTrial } from "../../scripts/mixed-page-trial.js";
import { createDatedFiles } from "../../scripts/dated-files.js";
import { checkedDatabase } from "./fixture.js";
const databaseUrl = process.env.LOR_TOPIC_SOURCE_URL!, db = await checkedDatabase(databaseUrl);
const repository = process.env.LOR_MIXED_DATED!, prefix = "Journal";
const trial = await installMixedPageTrial(db, {
  topic: { databaseUrl, repository: process.env.LOR_MIXED_TOPIC!, boundary: async point => {
    if (point === "after-projection" && process.env.LOR_MIXED_STOP === "1") { process.send?.({ point }); await new Promise(() => {}); }
  } },
  dated: { databaseUrl, repository, prefix, files: createDatedFiles({ repository, prefix }) },
});
try {
  const rows = await trial.writer.read(tx => tx`SELECT head_version FROM public.page ORDER BY slug`);
  process.send?.({ versions: rows.map(r => r.head_version) });
} finally { await trial.close(); await db.end(); process.disconnect?.(); }
