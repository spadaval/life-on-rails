// A real disposable HTTP process, used only within the isolated DB runner.
import { createServer } from "node:http";
import { sql, parseDatabaseUrl } from "../../src/db/client.js";
import { env } from "../../src/server/env.js";
import { handleAssistantRequest } from "../../src/server/assistantHttp.js";
import { handoffToAssistant } from "../../src/server/channel/channel.js";
import type { SubmissionHandoff } from "../../src/server/channel/submission.js";

if (!process.env.LOR_TEST_DATABASE_URL || env.DATABASE_URL !== process.env.LOR_TEST_DATABASE_URL ||
    !parseDatabaseUrl(env.DATABASE_URL).database.includes("test") || !process.env.SUBMISSION_RECORDING) {
  throw new Error("submission fixture requires an isolated test database and recording executable");
}
let release: (() => void) | undefined;
process.on("message", message => {
  if (message === "retarget") {
    env.LOR_CHANNEL_THREAD = "fictional-replacement-thread";
    env.LOR_T3_BIN = "/missing/fictional-replacement-command";
    release?.();
  }
  if (message === "release") release?.();
});
async function pause(phase: string) {
  if (process.env.SUBMISSION_PAUSE !== phase) return;
  const released = new Promise<void>(resolve => { release = resolve; });
  process.send?.({ phase });
  await released;
}
const handoff: SubmissionHandoff = async (text, destination) => {
  await pause("before");
  await handoffToAssistant(text, destination);
  await pause("after");
};
const server = createServer(async (incoming, outgoing) => {
  try {
    const chunks: Buffer[] = [];
    for await (const chunk of incoming) chunks.push(Buffer.from(chunk));
    const request = new Request("http://127.0.0.1/device/assistant", { method: incoming.method,
      headers: incoming.headers as Record<string, string>,
      ...(incoming.method === "GET" ? {} : { body: Buffer.concat(chunks).toString("utf8") }) });
    const response = await handleAssistantRequest(request, sql, handoff);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(await response.text());
  } catch { outgoing.writeHead(500); outgoing.end(); }
});
server.listen(0, "127.0.0.1", () => {
  const address = server.address();
  if (address && typeof address !== "string") process.send?.({ phase: "ready", port: address.port });
});
