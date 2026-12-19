// One synthetic inbound poll, never a WhatsApp API request or an agent reply.
// Intended ONLY for a disposable DB and an isolated T3 devReplay server.
import { env } from "../src/server/env.js";
import { sql, parseDatabaseUrl } from "../src/db/client.js";
import { pollOnce } from "../src/server/channel/channel.js";
import type { ChannelPort } from "../src/server/channel/client.js";

const [flag, id, text, ...rest] = process.argv.slice(2);
try {
  if (flag !== "--synthetic" || !id?.startsWith("wamid.synthetic.") || !text || rest.length ||
      process.env.LOR_ENV_FILE !== "/dev/null" || process.env.LOR_NO_JOBS !== "1" ||
      !parseDatabaseUrl(env.DATABASE_URL).database.endsWith("_test") ||
      env.DATABASE_URL !== process.env.LOR_TEST_DATABASE_URL ||
      !env.LOR_CHANNEL_T3_MCP_URL || !env.LOR_CHANNEL_T3_MCP_TOKEN_FILE || env.LOR_CHANNEL_KEY) {
    throw new Error("Use --synthetic wamid.synthetic.ID TEXT, /dev/null config, no jobs/channel key, matching disposable _test database URLs and explicit local MCP settings.");
  }
  const forbidden = async (): Promise<never> => { throw new Error("synthetic probe cannot use WhatsApp"); };
  const port: ChannelPort = {
    updates: async () => ({ nextOffset: 1, messages: [{ id, from: "synthetic-probe", timestamp: "1793000000", type: "text", text: { body: text } }] }),
    markRead: async () => {}, download: forbidden, upload: forbidden, send: forbidden,
  };
  const handled = await pollOnce(sql, port, forbidden, 0);
  console.log(JSON.stringify({ handled }));
} catch {
  // Do not echo config, HTTP errors or payloads. Recovery state remains in DB.
  console.error("Synthetic WhatsApp MCP probe failed; inspect saved channel_t3_attempt state and restore the original binding before retrying.");
  process.exitCode = 1;
} finally { await sql.end({ timeout: 1 }); }
