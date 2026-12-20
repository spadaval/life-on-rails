// Native receipts are keyed by commandId, independently of bearer sessions.
// This adapter has host-owner authority. It only issues short-lived grants at
// dispatch time; configuration inspection must never run the CLI.
import { execFile } from "node:child_process";
import { constants, closeSync, fstatSync, lstatSync, openSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import type { BigIntStats } from "node:fs";

const LIMIT = 65_536;
const TIMEOUT = 10_000;
class NativeFailure extends Error {}
export function nativeFailure(reason: string): never {
  throw new NativeFailure(`WhatsApp T3 native: ${reason}. Inbound delivery is unconfirmed. Preserve the saved attempt; see docs/whatsapp-native.md.`);
}
export interface NativeBinding {
  base: string; endpoint: string; thread: string; environment: string;
  store: string; executable: string; executableIdentity: string;
}
export interface NativeCommand {
  type: "message.dispatch"; createdBy: "user"; creationSource: "server";
  commandId: string; messageId: string; threadId: string; text: string;
  attachments: []; dispatchMode: { type: "queue_after_active" }; explicitQueue: true;
}
export interface NativeAcceptance {
  transport: "native"; sequence: number; commandId: string; messageId: string; threadId: string;
}
export interface LocalNative {
  binding: NativeBinding;
  queue(command: string): Promise<NativeAcceptance>;
}

export function nativeOrigin(raw: string): string {
  const m = /^http:\/\/(127\.0\.0\.1|\[::1\]):([0-9]+)$/.exec(raw);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 65535) nativeFailure("an explicit literal loopback HTTP origin and port are required");
  return `http://${m[1]}:${Number(m[2])}`;
}

function identity(s: BigIntStats): string {
  return `${s.dev}:${s.ino}:${s.birthtimeNs}`;
}
function privateDirectory(file: string): void {
  const s = lstatSync(file);
  if (!s.isDirectory() || s.uid !== process.getuid?.() || (s.mode & 0o077)) nativeFailure("owned private base and userdata directories are required");
}
function inspect(file: string, kind: "environment" | "runtime" | "store" | "executable"): { identity: string; text: string } {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const s = fstatSync(fd, { bigint: true });
    const read = kind === "environment" || kind === "runtime";
    // T3 creates its environment ID as 0666 & ~umask. The directory gates
    // access. Accept the owner's primary group only for that one file.
    const forbidden = kind === "environment" && s.gid === BigInt(process.getgid!()) ? 0o002n : 0o022n;
    if (!s.isFile() || s.uid !== BigInt(process.getuid!()) || s.nlink !== 1n || (s.mode & forbidden) ||
        (kind === "executable" && !(s.mode & 0o100n)) || (read && s.size > BigInt(LIMIT))) {
      nativeFailure("invalid owned installation file");
    }
    return { identity: identity(s), text: read ? readFileSync(fd, "utf8").trim() : "" };
  } finally { closeSync(fd); }
}
function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

/** Only metadata is inspected. Never open T3's database for SQL or read its bytes. */
export function localNative(baseDir: string, origin: string, thread: string, executable: string): LocalNative {
  try {
    const endpoint = nativeOrigin(origin);
    if (!path.isAbsolute(baseDir) || !path.isAbsolute(executable) || !thread) nativeFailure("absolute base, executable and existing thread are required");
    const base = realpathSync(baseDir);
    const bin = realpathSync(executable);
    privateDirectory(base);
    privateDirectory(path.join(base, "userdata"));
    const store = inspect(path.join(base, "userdata/statev2.sqlite"), "store").identity;
    const environment = inspect(path.join(base, "userdata/environment-id"), "environment").text;
    if (!environment || environment.length > 200) nativeFailure("missing environment identity");
    const runtime = object(JSON.parse(inspect(path.join(base, "userdata/server-runtime.json"), "runtime").text));
    if (runtime?.version !== 1 || runtime.origin !== endpoint || runtime.port !== Number(origin.split(":").at(-1)) ||
        !Number.isSafeInteger(runtime.pid) || Number(runtime.pid) <= 0 || typeof runtime.ownerId !== "string" || !runtime.ownerId) nativeFailure("runtime and loopback target differ");
    process.kill(Number(runtime.pid), 0);
    const binding: NativeBinding = { base, endpoint, thread, environment, store, executable: bin, executableIdentity: inspect(bin, "executable").identity };
    // The closure pins the configured paths too, catching symlink retargets.
    const check = () => {
      const current = localNative(baseDir, origin, thread, executable);
      if (!sameNativeBinding(current.binding, binding)) nativeFailure("installation or receipt store changed; reconcile before retrying");
    };
    return { binding, queue: command => queue(binding, command, check) };
  } catch (error) {
    if (error instanceof NativeFailure) throw error;
    return nativeFailure("cannot verify the installation, live runtime and receipt store");
  }
}

export function sameNativeBinding(a: NativeBinding, b: NativeBinding): boolean {
  return Object.keys(b).length === 7 && Object.keys(a).length === 7 &&
    (Object.keys(b) as (keyof NativeBinding)[]).every(key => a[key] === b[key]);
}
export function nativeCommand(commandId: string, messageId: string, threadId: string, text: string): NativeCommand {
  return { type: "message.dispatch", createdBy: "user", creationSource: "server", commandId, messageId, threadId, text,
    attachments: [], dispatchMode: { type: "queue_after_active" }, explicitQueue: true };
}

// execFile error objects include stdout/stderr and command arguments. Discard
// them completely; neither bearer nor ticket may escape into diagnostics.
async function cli(binding: NativeBinding, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(binding.executable, [...args, "--base-dir", binding.base], {
      cwd: binding.base, timeout: TIMEOUT, killSignal: "SIGKILL", maxBuffer: LIMIT,
      env: { PATH: process.env.PATH, HOME: process.env.HOME, T3CODE_HOME: binding.base, NO_PROXY: "*", no_proxy: "*" },
    }, (error, stdout) => error ? reject(new NativeFailure("WhatsApp T3 native: CLI failed; retain the unchanged attempt.")) : resolve(stdout));
  });
}

async function boundedJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) nativeFailure("missing ticket response");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > LIMIT) nativeFailure("ticket response exceeded limit");
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } finally { await reader.cancel().catch(() => {}); }
}

/** One connection, one command, no automatic resend or pending-ask response. */
async function dispatch(endpoint: string, token: string, command: string, check: () => void): Promise<number> {
  const signal = AbortSignal.timeout(TIMEOUT);
  const response = await fetch(`${endpoint}/api/auth/websocket-ticket/rpc`, {
    method: "POST", headers: { authorization: `Bearer ${token}` }, redirect: "error", signal,
  });
  if (!response.ok) { await response.body?.cancel(); nativeFailure(`ticket refused (HTTP ${response.status})`); }
  const ticket = object(await boundedJson(response))?.ticket;
  if (typeof ticket !== "string" || !ticket || ticket.length > LIMIT) nativeFailure("invalid ticket response");
  check();
  // Tickets occur only in this in-memory URL; never a process command line.
  const url = new URL("/ws", endpoint.replace("http:", "ws:"));
  url.searchParams.set("orchestrationProtocol", "2");
  url.searchParams.set("wsTicket", ticket);
  const ws = new WebSocket(url);
  return new Promise<number>((resolve, reject) => {
    let done = false;
    const finish = (sequence?: number) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      ws.close();
      if (sequence === undefined) reject(new NativeFailure("WhatsApp T3 native: transport or RPC result unconfirmed; retain the unchanged attempt."));
      else resolve(sequence);
    };
    const timer = setTimeout(() => finish(), TIMEOUT);
    ws.addEventListener("open", () => {
      try { check(); ws.send(`{"_tag":"Request","id":"1","tag":"orchestration.dispatchCommand","payload":${command},"headers":[]}`); }
      catch { finish(); }
    });
    ws.addEventListener("message", event => {
      try {
        if (typeof event.data !== "string" || Buffer.byteLength(event.data) > LIMIT) return finish();
        const decoded: unknown = JSON.parse(event.data);
        for (const frame of Array.isArray(decoded) ? decoded : [decoded]) {
          const f = object(frame);
          if (f?._tag === "Ping") { ws.send('{"_tag":"Pong"}'); continue; }
          if (f?.requestId !== "1") continue;
          if (f._tag !== "Exit") return finish();
          const exit = object(f.exit);
          const value = object(exit?.value);
          if (exit?._tag !== "Success" || !value || Object.keys(value).length !== 1 || !Number.isSafeInteger(value.sequence) || Number(value.sequence) < 0) return finish();
          check();
          finish(Number(value.sequence));
        }
      } catch { finish(); }
    });
    ws.addEventListener("error", () => finish());
    ws.addEventListener("close", () => finish());
  });
}

async function queue(binding: NativeBinding, command: string, check: () => void): Promise<NativeAcceptance> {
  let sessionId: string | undefined;
  try {
    const c = JSON.parse(command) as NativeCommand;
    if (c.threadId !== binding.thread || !c.commandId || !c.messageId || typeof c.text !== "string" || !c.text ||
        command !== JSON.stringify(nativeCommand(c.commandId, c.messageId, c.threadId, c.text))) nativeFailure("invalid frozen queue command");
    check();
    const issued = object(JSON.parse(await cli(binding, ["auth", "session", "issue", "--scope", "orchestration:operate", "--ttl", "2m", "--json"])));
    // Capture a valid cleanup ID even if another field fails validation.
    if (typeof issued?.sessionId === "string" && /^[A-Za-z0-9:_-]{1,200}$/.test(issued.sessionId)) sessionId = issued.sessionId;
    const expires = typeof issued?.expiresAt === "string" ? Date.parse(issued.expiresAt) : NaN;
    if (!sessionId || typeof issued?.token !== "string" || !/^[A-Za-z0-9._~+\/-]{32,}={0,2}$/.test(issued.token) ||
        issued.method !== "bearer-access-token" || JSON.stringify(issued.scopes) !== '["orchestration:operate"]' ||
        !(expires > Date.now() && expires <= Date.now() + 125_000)) nativeFailure("unexpected CLI grant; refuse broader or expired authorization");
    check();
    const sequence = await dispatch(binding.endpoint, issued.token, command, check);
    return { transport: "native", sequence, commandId: c.commandId, messageId: c.messageId, threadId: c.threadId };
  } catch (error) {
    if (error instanceof NativeFailure) throw error;
    return nativeFailure("authorization or transport failed");
  } finally {
    if (sessionId) {
      // If the installation changed, do not let revoke follow another runtime.
      // A failed cleanup leaves at most the two-minute grant; no renewal exists.
      try { check(); await cli(binding, ["auth", "session", "revoke", sessionId]); } catch { /* bounded TTL */ }
    }
  }
}
