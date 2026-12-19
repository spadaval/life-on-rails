import { createServer } from "node:http";
import type { QueueCall, T3Receipt } from "../../src/server/channel/t3-mcp.js";

export const FIXTURE_TOKEN = "fictional-persistent-oauth-credential-0001";

/** Matches T3's initialize + notification + tools/call protocol, and its
 * credential-scoped receipt contract across fresh HTTP protocol sessions.
 * Real-server evidence is documented separately; this fake cannot prove it.
 */
export async function t3Fixture() {
  const sessions = new Set<string>();
  const receipts = new Map<string, { call: QueueCall; receipt: T3Receipt }>();
  const calls: QueueCall[] = [];
  const state = {
    calls, sessions, receipts, requests: 0, accepted: 0, pendingQuestion: "existing-question",
    format: "sse" as "sse" | "json", refuse: false, invalid: false, redirect: "", drop: false,
    onAccepted: undefined as (() => void) | undefined,
  };
  const server = createServer(async (req, res) => {
    state.requests++;
    if (req.headers.authorization !== `Bearer ${FIXTURE_TOKEN}`) { res.writeHead(401).end("sensitive body"); return; }
    if (state.redirect) { res.writeHead(307, { location: state.redirect }).end(); return; }
    if (req.method === "DELETE") { sessions.delete(String(req.headers["mcp-session-id"])); res.writeHead(204).end(); return; }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const message = JSON.parse(Buffer.concat(chunks).toString());
    const reply = (result: object) => {
      const body = JSON.stringify({ jsonrpc: "2.0", id: message.id, result });
      if (state.format === "json") res.writeHead(200, { "content-type": "application/json" }).end(body);
      else {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(': heartbeat\r\n\r\ndata: {"jsonrpc":"2.0","method":"notifications/message"}\r\n\r\n');
        // Leave the SSE open; the client must finish when its result arrives.
        res.write(`event: message\r\ndata: ${body}\r\n\r\n`);
      }
    };
    if (message.method === "initialize") {
      const session = `protocol-session-${state.requests}`;
      sessions.add(session);
      res.setHeader("mcp-session-id", session);
      reply({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "fixture-t3", version: "1" } });
      return;
    }
    if (!sessions.has(String(req.headers["mcp-session-id"])) || req.headers["mcp-protocol-version"] !== "2025-06-18") { res.writeHead(400).end(); return; }
    if (message.method === "notifications/initialized") { res.writeHead(202).end(); return; }
    if (message.method !== "tools/call" || message.params?.name !== "t3_thread_send") { res.writeHead(400).end(); return; }
    const call = message.params.arguments as QueueCall;
    calls.push(call);
    if (call.mode !== "queue" || !call.clientRequestId) { res.writeHead(400).end(); return; }
    if (state.refuse) { reply({ isError: true, content: [{ type: "text", text: '{"code":"thread_not_sendable","message":"fixture refusal"}' }] }); return; }
    const key = `${req.headers.authorization}:${call.clientRequestId}`;
    const existing = receipts.get(key);
    // T3 checks the destination, but does not compare text on receipt replay.
    // Assertions on calls must catch any change to LoR's saved message.
    if (existing && existing.call.threadId !== call.threadId) { reply({ isError: true }); return; }
    const receipt = existing?.receipt ?? { messageId: `message-${++state.accepted}`, runId: `queued-run-${state.accepted}` };
    receipts.set(key, { call, receipt });
    state.onAccepted?.();
    if (state.drop) { req.socket.destroy(); return; }
    reply({ content: [], structuredContent: state.invalid ? {} : { threadId: call.threadId, ...receipt, status: "queued", delivery: "queued" } });
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fixture did not bind");
  return { state, endpoint: `http://127.0.0.1:${address.port}/mcp`, close: () => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()); }) };
}
