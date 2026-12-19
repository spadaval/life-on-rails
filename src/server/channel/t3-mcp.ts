// A deliberately narrow MCP client: one bounded queue call, under the same
// OAuth client session. Each HTTP connection may start a fresh MCP session.
import { createHash } from "node:crypto";
import { constants, closeSync, fstatSync, openSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { ENV_FILE } from "../env.js";

const VERSION = "2025-06-18";
const MAX_RESPONSE = 1_048_576;

export interface QueueCall {
  threadId: string;
  message: string;
  mode: "queue";
  clientRequestId: string;
}
export interface T3Receipt { messageId: string; runId: string }
export interface McpBinding { endpoint: string; credential: string; thread: string }
export interface LocalMcp {
  binding: McpBinding;
  queue: (call: QueueCall) => Promise<T3Receipt>;
}

// Only these locally authored reasons may reach the channel log.
class McpFailure extends Error {}

function fail(detail: string): never {
  // Never include a response body, URL, filesystem error or bearer in logs.
  throw new McpFailure(`WhatsApp T3 MCP: ${detail}. Inbound delivery is unconfirmed. Preserve any saved attempt and check docs/whatsapp-mcp.md before changing settings.`);
}

/** Strict literals avoid DNS, proxy discovery, redirects and implicit ports. */
export function localEndpoint(raw: string): string {
  const match = /^http:\/\/(127\.0\.0\.1|\[::1\]):([0-9]+)\/mcp$/.exec(raw);
  if (!match) fail("an explicit loopback HTTP /mcp endpoint with a port is required");
  const port = Number(match[2]);
  if (port < 1 || port > 65535) fail("invalid loopback port");
  return `http://${match[1]}:${port}/mcp`;
}

/** Caller owns the dedicated raw OAuth access-token file; LoR never mints it. */
export function localMcp(endpoint: string, tokenFile: string, thread: string): LocalMcp {
  const url = localEndpoint(endpoint);
  if (!thread || !path.isAbsolute(tokenFile)) fail("a thread and absolute credential-file path are required");
  let token: string;
  try {
    const fd = openSync(tokenFile, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = fstatSync(fd);
      const env = statSync(ENV_FILE, { throwIfNoEntry: false });
      if (env?.dev === stat.dev && env.ino === stat.ino) fail("the credential must have its own file");
      if (!stat.isFile() || (stat.mode & 0o777) !== 0o600 || stat.uid !== process.getuid?.() || stat.nlink !== 1 || stat.size > 16_384) fail("credential file must be an owned, private regular file (0600)");
      token = readFileSync(fd, "utf8").trim();
      if (!/^[A-Za-z0-9._~+\/-]{32,}={0,2}$/.test(token)) fail("invalid credential file");
    } finally { closeSync(fd); }
  } catch (error) {
    if (error instanceof McpFailure) throw error;
    fail("cannot read the dedicated protected credential file (0600)");
  }
  const binding = { endpoint: url, credential: createHash("sha256").update(token).digest("hex"), thread };
  return { binding, queue: call => queue(url, token, call) };
}

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

/** Read JSON or SSE until the matching result, even if an SSE stream stays open. */
async function rpcResult(response: Response, id: number): Promise<Record<string, unknown>> {
  const reader = response.body?.getReader();
  if (!reader) fail("missing protocol response");
  const sse = response.headers.get("content-type")?.split(";")[0] === "text/event-stream";
  const decoder = new TextDecoder();
  let buffer = "";
  let bytes = 0;
  const parse = (text: string) => {
    const envelope = object(JSON.parse(text));
    if (envelope?.jsonrpc !== "2.0" || envelope.id !== id) return null;
    if (envelope.error !== undefined) fail("RPC refused or failed");
    return object(envelope.result) ?? fail("invalid RPC result");
  };
  try {
    for (;;) {
      const chunk = await reader.read();
      bytes += chunk.value?.length ?? 0;
      if (bytes > MAX_RESPONSE) fail("protocol response exceeded the size limit");
      buffer += decoder.decode(chunk.value, { stream: !chunk.done });
      if (sse) {
        buffer = buffer.replace(/\r\n/g, "\n");
        let end: number;
        while ((end = buffer.indexOf("\n\n")) >= 0) {
          const event = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const data = event.split("\n").filter(line => line.startsWith("data:")).map(line => line.slice(5).trimStart()).join("\n");
          if (data) { const result = parse(data); if (result) return result; }
        }
      }
      if (chunk.done) break;
    }
    if (!sse) { const result = parse(buffer); if (result) return result; }
    return fail("missing matching protocol result");
  } finally { await reader.cancel().catch(() => {}); }
}

async function queue(endpoint: string, token: string, call: QueueCall): Promise<T3Receipt> {
  const signal = AbortSignal.timeout(20_000);
  let session: string | null = null;
  let initialized = false;
  const headers = () => ({
    authorization: `Bearer ${token}`, accept: "application/json, text/event-stream",
    "content-type": "application/json", ...(session ? { "mcp-session-id": session } : {}),
    ...(initialized ? { "mcp-protocol-version": VERSION } : {}),
  });
  const post = async (message: object) => {
    const response = await fetch(endpoint, { method: "POST", headers: headers(), body: JSON.stringify(message), redirect: "error", signal });
    session = response.headers.get("mcp-session-id") ?? session;
    if (!response.ok) { await response.body?.cancel(); fail(`HTTP ${response.status}`); }
    return response;
  };
  try {
    const init = await rpcResult(await post({ jsonrpc: "2.0", id: 1, method: "initialize", params: {
      protocolVersion: VERSION, capabilities: {}, clientInfo: { name: "lor-whatsapp", version: "1" },
    } }), 1);
    if (init.protocolVersion !== VERSION || !session) fail("unsupported MCP handshake");
    initialized = true;
    const ready = await post({ jsonrpc: "2.0", method: "notifications/initialized" });
    await ready.body?.cancel();
    const result = await rpcResult(await post({ jsonrpc: "2.0", id: 2, method: "tools/call", params: {
      name: "t3_thread_send", arguments: call,
    } }), 2);
    if (result.isError === true) fail("tool refused or failed");
    const receipt = object(result.structuredContent);
    if (receipt?.threadId !== call.threadId || typeof receipt.messageId !== "string" || !receipt.messageId ||
      typeof receipt.runId !== "string" || !receipt.runId || !["queued", "started"].includes(String(receipt.delivery))) fail("missing acceptance receipt");
    return { messageId: receipt.messageId, runId: receipt.runId };
  } catch (error) {
    if (error instanceof McpFailure) throw error;
    return fail(signal.aborted ? "call timed out" : "transport or protocol failure");
  } finally {
    if (session) {
      // Session cleanup cannot turn an accepted delivery into a failed attempt.
      await fetch(endpoint, { method: "DELETE", headers: headers(), redirect: "error", signal: AbortSignal.timeout(2_000) })
        .then(r => r.body?.cancel()).catch(() => {});
    }
  }
}
