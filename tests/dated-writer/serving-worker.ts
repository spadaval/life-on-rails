// Source entry used to check real boot wiring without bundling or jobs.
import { sql } from "../../src/db/client.js";
import { boot } from "../../src/server/boot.js";
import { readPage } from "../../src/server/memory/pages.js";
import { pageWriter } from "../../src/server/memory/client.js";
import { closeDatedServing } from "../../src/server/memory/datedServing.js";
if (process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1" ||
    process.env.DATABASE_URL !== process.env.LOR_DATED_SOURCE_URL || !process.env.LOR_DATED_SOURCE_URL?.includes("_test?")) throw Error("disposable source only");
process.env.LOR_RUN_JOBS = "1";
try {
  boot(); await globalThis.__lorReady;
  let result: string;
  try { result = (await readPage(sql, "days/2026-12-01")).body; }
  catch (e) { result = (e as { code: string }).code; }
  const [row] = await sql`SELECT to_regclass('lor_dated_writer.control') IS NOT NULL AS present`;
  console.log(JSON.stringify({ checked: true, result, registered: !!pageWriter(sql, "weeks/2027-w01"), installed: row!.present,
    control: (await readPage(sql, "notes/control")).body }));
} finally { await closeDatedServing(); await sql.end(); }
