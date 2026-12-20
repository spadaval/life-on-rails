// Node 22 entry: resolve the checkout loader without depending on cwd or a pnpm PATH.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { parseEnv } from "node:util";
import { tsImport } from "tsx/esm/api";

try {
  if (process.argv.length !== 2) throw new Error("unexpected arguments");
  const file = process.env.LOR_ENV_FILE ?? path.join(homedir(), ".config/life-on-rails/env");
  let settings = {};
  try { settings = parseEnv(readFileSync(file, "utf8")); }
  catch (error) { if (process.env.LOR_ENV_FILE !== undefined || error.code !== "ENOENT") throw error; }
  const config = Object.fromEntries(["DATABASE_URL", "LOR_DATED_MODE", "LOR_DATED_REPOSITORY", "LOR_DATED_PREFIX",
    "LOR_TOPIC_MODE", "LOR_TOPIC_REPOSITORY", "LOR_TOPIC_PREFIX"]
    .map(key => [key, process.env[key] ?? settings[key]]));
  // Lazy page helpers must not load unrelated settings or boot the application.
  process.env.LOR_ENV_FILE = "/dev/null";
  process.env.LOR_NO_JOBS = "1";
  process.env.LOR_TEST_SKIP_BOOT = "1";
  process.umask(0o077);
  const { backupPostgres } = await tsImport("./backup-postgres.ts", import.meta.url);
  const kind = await backupPostgres(config);
  process.stdout.write(`backup ok: ${kind}\n`);
} catch {
  // Database, Git and filesystem errors may contain private text and paths.
  process.stderr.write("backup refused: check local database, page settings and vault; retain partial captures and see docs/page-backup.md\n");
  process.exitCode = 1;
}
