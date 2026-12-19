// No real network: model a transport which accepts each request afresh, then
// kills this server process before it can record the delivery or acknowledge.
import { appendFileSync } from "node:fs";
import { sql } from "../../src/db/client.js";
import { env } from "../../src/server/env.js";
import { handleApi } from "../../src/server/api/v1.js";

if (!process.env.LOR_TEST_DATABASE_URL || env.DATABASE_URL !== process.env.LOR_TEST_DATABASE_URL ||
    !new URL(env.DATABASE_URL).pathname.includes("test")) throw new Error("requires disposable test database");
const [gmailId, acceptedFile] = process.argv.slice(2);
if (!gmailId || !acceptedFile) throw new Error("gmail ID and recording file required");
env.LOR_CHANNEL_KEY = "fictional-key";
env.LOR_CHANNEL_THREAD = "fictional-inbox";
env.LOR_AGENT_TOKEN = "test-agent-token-000";
await sql`INSERT INTO sync_cursor (name, token) VALUES ('channel_recipient', 'fictional-recipient')`;
globalThis.fetch = async input => {
  if (String(input) !== "https://api.whatsapp.com/agent/v1/messages") throw new Error("network disabled");
  appendFileSync(acceptedFile, "accepted\n");
  process.exit(42);
};
await handleApi(new Request("http://localhost/api/v1/messages", {
  method: "POST", headers: { authorization: "Bearer test-agent-token-000", "content-type": "application/json" },
  body: JSON.stringify({ thread: "crashed-server", mail_id: gmailId, text: "Fictional external message", whatsapp: true }),
}));
throw new Error("fixture should have exited during transport acceptance");
