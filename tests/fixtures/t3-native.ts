import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import type { Socket } from "node:net";
import type { NativeCommand } from "../../src/server/channel/t3-native.js";

/** Entirely fictional owner CLI and loopback Effect RPC peer. No T3 process,
 * credentials, provider or SQL store is involved. Raw WebSocket framing keeps
 * the harness independent of an extra dependency. */
export async function nativeFixture(dir: string) {
  mkdirSync(path.join(dir, "userdata"), { mode: 0o700 });
  writeFileSync(path.join(dir, "userdata/statev2.sqlite"), "fictional receipt store", { mode: 0o600 });
  writeFileSync(path.join(dir, "userdata/environment-id"), "fictional-environment", { mode: 0o600 });
  const bin = path.join(dir, "fake-t3");
  writeFileSync(bin, `#!${process.execPath}
const fs = require('node:fs');
const p = require('node:path');
const args = process.argv.slice(2);
const base = args.at(-1);
if (args.at(-2) !== '--base-dir' || base !== __dirname) process.exit(2);
fs.appendFileSync(p.join(base, 'cli.jsonl'), JSON.stringify(args) + '\\n');
const settings = JSON.parse(fs.readFileSync(p.join(base, 'cli-settings.json'), 'utf8'));
if (settings.fail) { console.error('fictional-secret-stderr'); process.exit(3); }
if (args[2] === 'issue') {
  const n = Number(fs.existsSync(p.join(base, 'serial')) ? fs.readFileSync(p.join(base, 'serial'), 'utf8') : 0) + 1;
  fs.writeFileSync(p.join(base, 'serial'), String(n));
  const value = {sessionId: 'fictional-session-' + n, token: 'fictional-bearer-credential-private-' + n, method: 'bearer-access-token', scopes: ['orchestration:operate'], expiresAt: new Date(Date.now() + 120000).toISOString(), ...settings};
  console.log(JSON.stringify(value));
} else if (args[2] !== 'revoke') process.exit(2);
`, { mode: 0o700 });
  writeFileSync(path.join(dir, "cli-settings.json"), "{}");
  const receipts = new Map<string, { thread: string; sequence: number }>();
  const calls: NativeCommand[] = [];
  const tokens: string[] = [];
  const state = { calls, tokens, receipts, accepted: 0, requests: 0, drop: false, invalid: false, refuse: false,
    expired: false, redirect: false, malformed: false, wrongId: false, pendingQuestion: "fictional-pending-question",
    onAccepted: undefined as (() => void) | undefined, onTicket: undefined as (() => void) | undefined };
  const sockets = new Set<Socket>();
  const server = createServer((req, res) => {
    state.requests++;
    if (req.url !== "/api/auth/websocket-ticket/rpc" || req.method !== "POST") { res.writeHead(404).end(); return; }
    tokens.push(String(req.headers.authorization));
    state.onTicket?.();
    if (state.redirect) { res.writeHead(307, { location: "http://127.0.0.1:1/leak" }).end(); return; }
    if (state.expired || !/^Bearer fictional-bearer-credential-private-\d+$/.test(String(req.headers.authorization))) { res.writeHead(401).end("fictional-private-error-body"); return; }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ticket: "fictional-ticket-private" }));
  });
  server.on("connection", socket => { sockets.add(socket); socket.on("close", () => sockets.delete(socket)); });
  server.on("upgrade", (req, socket) => {
    if (req.url !== "/ws?orchestrationProtocol=2&wsTicket=fictional-ticket-private") { socket.destroy(); return; }
    const accept = createHash("sha1").update(String(req.headers["sec-websocket-key"]) + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    let buffer = Buffer.alloc(0);
    const send = (value: unknown) => {
      const data = Buffer.from(JSON.stringify(value));
      const header = Buffer.alloc(data.length < 126 ? 2 : 4);
      header[0] = 0x81;
      if (data.length < 126) header[1] = data.length;
      else { header[1] = 126; header.writeUInt16BE(data.length, 2); }
      socket.write(Buffer.concat([header, data]));
    };
    socket.on("error", () => {});
    socket.on("data", chunk => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 2) {
        const opcode = buffer[0]! & 15;
        if (opcode === 8) { socket.end(Buffer.from([0x88, 0])); return; }
        let length = buffer[1]! & 127;
        let offset = 2;
        if (length === 126) { if (buffer.length < 4) return; length = buffer.readUInt16BE(2); offset = 4; }
        if (length === 127) { socket.destroy(); return; }
        if (buffer.length < offset + 4 + length) return;
        const mask = buffer.subarray(offset, offset + 4);
        const data = Buffer.from(buffer.subarray(offset + 4, offset + 4 + length));
        buffer = buffer.subarray(offset + 4 + length);
        for (let i = 0; i < data.length; i++) data[i] = data[i]! ^ mask[i % 4]!;
        const frame = JSON.parse(data.toString());
        if (frame._tag === "Pong") continue;
        if (frame._tag !== "Request" || frame.id !== "1" || frame.tag !== "orchestration.dispatchCommand" || JSON.stringify(frame.headers) !== "[]") { socket.destroy(); return; }
        const c = frame.payload as NativeCommand;
        calls.push(c);
        const result = (value: unknown) => send({ _tag: "Exit", requestId: state.wrongId ? "wrong" : "1", exit: value });
        if (state.refuse) { result({ _tag: "Failure", cause: "fictional-private-rpc-failure" }); continue; }
        const saved = receipts.get(c.commandId);
        if (saved && saved.thread !== c.threadId) { result({ _tag: "Failure" }); continue; }
        const receipt = saved ?? { thread: c.threadId, sequence: ++state.accepted };
        receipts.set(c.commandId, receipt);
        state.onAccepted?.();
        if (state.drop) { socket.destroy(); continue; }
        if (state.malformed) { socket.write(Buffer.from([0x81, 1, 0x7b])); continue; }
        send({ _tag: "Ping" });
        result({ _tag: "Success", value: state.invalid ? { sequence: -1 } : { sequence: receipt.sequence } });
        if (state.wrongId) socket.end();
      }
    });
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw Error("fixture binding failed");
  const endpoint = `http://127.0.0.1:${address.port}`;
  const runtime = { version: 1, pid: process.pid, port: address.port, origin: endpoint, ownerId: "fictional-owner", startedAt: new Date().toISOString() };
  writeFileSync(path.join(dir, "userdata/server-runtime.json"), JSON.stringify(runtime), { mode: 0o600 });
  return { state, bin, endpoint, runtime,
    cliCalls: () => { try { return readFileSync(path.join(dir, "cli.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line) as string[]); } catch { return []; } },
    grant: (value: object) => writeFileSync(path.join(dir, "cli-settings.json"), JSON.stringify(value)),
    close: () => new Promise<void>(resolve => { for (const socket of sockets) socket.destroy(); server.close(() => resolve()); }) };
}
