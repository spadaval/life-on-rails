// Runs once when the server bundle is loaded by the production entry
// (scripts/serve.mjs sets LOR_RUN_JOBS=1). Under `vite dev` this does nothing,
// so a dev server can never own the clock. LOR_NO_JOBS=1 (the throwaway test
// server, scripts/ui-server.sh) serves without the scheduler or the channel:
// they would poll WhatsApp, Google and mail with the real keys in the env file.
import { sql } from "../db/client.js";
import { env } from "./env.js";
import { initializePageWriter } from "./memory/client.js";
import { ensureSeed } from "../db/seed.js";
import { channelConfigured, runChannelLoop } from "./channel/channel.js";
import { JOBS } from "./jobs/registry.js";
import { registerJobs, startScheduler } from "./jobs/scheduler.js";
import { errorMessage, log } from "./log.js";

declare global {
  // eslint-disable-next-line no-var
  var __lorReady: Promise<void> | undefined;
}

async function start(): Promise<void> {
  if ((env.LOR_DATED_MODE || env.LOR_DATED_REPOSITORY || env.LOR_DATED_PREFIX) && !process.env.DATABASE_URL) {
    log("error", "dated serving requires an explicit DATABASE_URL");
    process.exit(1);
  }
  try {
    await sql`SELECT 1`;
    await ensureSeed(sql);
  } catch (err) {
    log("error", "database unavailable at boot", { err: errorMessage(err) });
    process.exit(1);
  }
  if (env.LOR_DATED_MODE || env.LOR_DATED_REPOSITORY || env.LOR_DATED_PREFIX) {
    try { await initializePageWriter(sql); }
    catch { log("error", "dated pages unavailable; check dated writer settings and storage"); }
  }
  if (process.env.LOR_NO_JOBS === "1") return;
  registerJobs(JOBS);
  await startScheduler();
  if (channelConfigured()) void runChannelLoop(sql);
}

export function boot(): void {
  if (process.env.LOR_RUN_JOBS !== "1" || globalThis.__lorReady) return;
  globalThis.__lorReady = start();
}
