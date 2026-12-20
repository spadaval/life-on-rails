// One fictional inbound event. This is a receiver coordinator probe, never a
// WhatsApp client, server launcher or general thread sender.
import { env } from "../src/server/env.js";
import { parseDatabaseUrl, sql } from "../src/db/client.js";
import { pollOnce } from "../src/server/channel/channel.js";
import type { ChannelPort } from "../src/server/channel/client.js";

const [flag, id, text, ...rest] = process.argv.slice(2);
try {
  if (flag !== "--synthetic" || !id?.startsWith("wamid.synthetic.") || !text || rest.length ||
      process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1" ||
      !parseDatabaseUrl(env.DATABASE_URL).database.endsWith("_test") || env.DATABASE_URL !== process.env.LOR_TEST_DATABASE_URL ||
      !env.LOR_CHANNEL_T3_NATIVE_BASE_DIR || !env.LOR_CHANNEL_T3_NATIVE_URL || !env.LOR_CHANNEL_THREAD ||
      env.LOR_CHANNEL_T3_MCP_URL || env.LOR_CHANNEL_T3_MCP_TOKEN_FILE || env.LOR_CHANNEL_KEY) {
    throw Error("Explicit synthetic native probe settings required");
  }
  const forbidden = async (): Promise<never> => { throw Error("synthetic probe forbids WhatsApp operations"); };
  const port: ChannelPort = { updates: async () => ({ nextOffset: 1, messages: [{ id, from: "synthetic-probe", timestamp: "1793000000", type: "text", text: { body: text } }] }),
    markRead: async () => {}, download: forbidden, upload: forbidden, send: forbidden };
  console.log(JSON.stringify({ handled: await pollOnce(sql, port, forbidden, 0) }));
} catch {
  console.error("Synthetic native probe failed. Preserve held attempts and reconcile the original binding before retrying.");
  process.exitCode = 1;
} finally { await sql.end({ timeout: 1 }); }
