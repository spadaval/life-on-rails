#!/usr/bin/env node
// Production entry: the only thing that listens and the only thing that starts
// the scheduler. Run by lor-web.service as `node scripts/serve.mjs`.
//
// The listeners, one process. Who may use the off-box ones is src/server/access.ts.
//   LOR_BIND:LOR_PORT        everything, no identity check. On-box use only.
//   127.0.0.1:LOR_SERVE_PORT UI and /device/ for the owner's other devices,
//                            published by `tailscale serve`. Every request must
//                            carry the owner's Tailscale login. /api/ is not routed.
//   127.0.0.1:LOR_CF_PORT    the same, published by `cloudflared`, when
//                            LOR_CF_ACCESS_TEAM and LOR_CF_ACCESS_AUD are set. Every
//                            request must carry a Cloudflare Access token: the
//                            owner's, or the phone's Service Token (/device/ only).
//   Those three serve LOR_LAB_DIR read-only at /lab/ when it is set (scripts/lab/serve.mjs).
//   Neither proxied listener takes the WhatsApp backup upload.
//   LOR_TRMNL_BIND:LOR_TRMNL_PORT  the TRMNL X on the home network, when set: only
//                            the firmware's three calls and its image, keyed.
//   LOR_LAN_BACKUP_BIND:LOR_LAN_BACKUP_PORT  the phone on the home network, when
//                            set: only the WhatsApp backup upload, signed.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "srvx";
import { serveStatic } from "srvx/static";
import { labStatic } from "./lab/serve.mjs";
// TypeScript, loaded as it is: Node strips the types (22.18 and later).
import { accessVerifier, assertLanBind, cloudflareGate, lanBackup, tailscaleGate } from "../src/server/access.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envFile = process.env.LOR_ENV_FILE ?? path.join(homedir(), ".config/life-on-rails/env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const bundle = path.join(root, "dist/server/server.js");
if (!existsSync(bundle)) {
  console.error(`missing ${bundle}: run pnpm build`);
  process.exit(1);
}

process.env.LOR_RUN_JOBS = "1";
process.env.LOR_ROOT = root;
const { default: app } = await import(bundle);
// Database ping, seed, and scheduler start; exits non-zero if the database is down.
await globalThis.__lorReady;

const hostname = process.env.LOR_BIND || "127.0.0.1";
const port = Number(process.env.LOR_PORT || 3847);
const servePort = Number(process.env.LOR_SERVE_PORT || 3848);
const owner = (process.env.LOR_OWNER_LOGIN || "").trim().toLowerCase();

// srvx's own SIGTERM handling closes the listeners but leaves the process up, and
// the scheduler and the channel loop keep it running: a stopped test server went
// on polling WhatsApp. A signal ends the process.
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => process.exit(0));

const assets = serveStatic({ dir: path.join(root, "dist/client") });
const lab = labStatic((process.env.LOR_LAB_DIR || "").trim() || null);
const fetch = (request) => app.fetch(request);

// /api/ is for processes on this box. The listener binds loopback by default;
// this holds even if LOR_BIND is ever widened by mistake.
const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const apiFromLoopbackOnly = (request, next) => {
  if (new URL(request.url).pathname.startsWith("/api/") && !LOOPBACK.has(request.ip ?? "")) {
    return new Response("forbidden\n", { status: 403 });
  }
  return next();
};

// srvx starts binding asynchronously. Only its ready promise confirms that
// this process owns the port. A missing primary listener must fail startup.
await serve({ hostname, port, fetch, middleware: [apiFromLoopbackOnly, lab, assets], silent: true, gracefulShutdown: false }).ready();
console.log(JSON.stringify({ ts: new Date().toISOString(), level: "info", msg: "listening", hostname, port }));

const say = (level, msg, extra) => console.log(JSON.stringify({ ts: new Date().toISOString(), level, msg, ...extra }));

if (owner) {
  try {
    await serve({ hostname: "127.0.0.1", port: servePort, fetch, middleware: [tailscaleGate(owner), lab, assets], silent: true, gracefulShutdown: false }).ready();
    say("info", "listening (owner only)", { hostname: "127.0.0.1", port: servePort });
  } catch (err) {
    say("error", "owner listener not started", { err: String(err?.message ?? err) });
  }
}

// cloudflared's own listener, so a request can never choose which proof of
// identity is checked: this port reads Cloudflare Access's token and nothing else.
const cfTeam = (process.env.LOR_CF_ACCESS_TEAM || "").trim().toLowerCase();
const cfAud = (process.env.LOR_CF_ACCESS_AUD || "").trim();
if (cfTeam && cfAud) {
  const cfPort = Number(process.env.LOR_CF_PORT || 3851);
  try {
    const { verify } = accessVerifier({ team: cfTeam, aud: cfAud });
    const gate = cloudflareGate({ verify, owner, serviceId: (process.env.LOR_CF_ACCESS_SERVICE_ID || "").trim() });
    await serve({ hostname: "127.0.0.1", port: cfPort, fetch, middleware: [gate, lab, assets], silent: true, gracefulShutdown: false }).ready();
    say("info", "listening (cloudflare access)", { hostname: "127.0.0.1", port: cfPort });
  } catch (err) {
    say("error", "cloudflare listener not started", { err: String(err?.message ?? err) });
  }
}

// The phone's nightly WhatsApp backup, on the home network only: it is too big
// for Cloudflare's 100 MB limit and has no business on cellular. Without a
// token (or with a short one) the listener does not bind.
const lanBind = (process.env.LOR_LAN_BACKUP_BIND || "").trim();
if (lanBind) {
  const lanPort = Number(process.env.LOR_LAN_BACKUP_PORT || 3850);
  try {
    const safeBind = assertLanBind(lanBind);
    const lanFetch = lanBackup({ token: (process.env.LOR_LAN_BACKUP_TOKEN || "").trim(), forward: fetch });
    await serve({ hostname: safeBind, port: lanPort, fetch: lanFetch, silent: true, gracefulShutdown: false }).ready();
    say("info", "listening (lan backup)", { hostname: safeBind, port: lanPort });
  } catch (err) {
    say("error", "lan backup listener not started", { err: String(err?.message ?? err) });
  }
}

// The wall display cannot join the tailnet. Its firmware calls /api/setup,
// /api/display and /api/log at the base URL it was given, then fetches the
// images and (when offered) the firmware build they name; nothing else is routed.
const trmnlBind = (process.env.LOR_TRMNL_BIND || "").trim();
if (trmnlBind) {
  const trmnlPort = Number(process.env.LOR_TRMNL_PORT || 3849);
  const FIRMWARE = { "/api/setup": "/trmnl/setup", "/api/display": "/trmnl/display", "/api/log": "/trmnl/log" };
  const trmnlFetch = async (request) => {
    const url = new URL(request.url);
    const to = FIRMWARE[url.pathname] ?? (/^\/trmnl\/(image|firmware)\//.test(url.pathname) ? url.pathname : null);
    if (!to) return new Response("not found\n", { status: 404 });
    url.pathname = to;
    const body = request.method === "POST" ? await request.text() : undefined;
    return app.fetch(new Request(url, { method: request.method, headers: request.headers, body }));
  };
  try {
    await serve({ hostname: trmnlBind, port: trmnlPort, fetch: trmnlFetch, silent: true, gracefulShutdown: false }).ready();
    console.log(JSON.stringify({ ts: new Date().toISOString(), level: "info", msg: "listening (trmnl)", hostname: trmnlBind, port: trmnlPort }));
  } catch (err) {
    say("error", "trmnl listener not started", { err: String(err?.message ?? err) });
  }
}
