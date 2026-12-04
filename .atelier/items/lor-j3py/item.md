---
schema: atelier.item
schema_version: 3
id: lor-j3py
title: 'Phase 1a: Cloudflare Access verification and LAN-only WhatsApp backup listener'
status: approved
mission: lor-5soc
labels:
- reset
- phase-1
priority: high
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A174b2535-8af9-4377-8b72-59de6944b8a0
- mcp:launch:783e96e0438d0eab5d2f8dd6a76a619d0699c7dd5d338c2c4d969e81375e5623
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.478305211Z
---

## Goal

Give Cloudflare Tunnel its own fail-closed listener (`127.0.0.1:3851`, separate from Tailscale Serve's `:3848`) that verifies Cloudflare Access's signed `Cf-Access-Jwt-Assertion` JWTs (owner web SSO vs. device-scoped Service Token), and add a dedicated LAN-only token-authenticated listener (`LOR_LAN_BACKUP_BIND:3850`) with a home-identity health probe for `POST /device/whatsapp-backup`.

## Done when

- [x] A pure auth module (`src/server/access.ts`) verifies Cloudflare Access `Cf-Access-Jwt-Assertion` RS256 JWTs against `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs` JWKS (in-memory cache + rotation refresh on unknown `kid`; verifies signature, `aud`, `iss`, `exp`, `nbf`): owner user JWT (`email === LOR_OWNER_LOGIN`) is allowed on UI, `/lab/`, `/device/*` (except `/device/whatsapp-backup`), and `/ingest`; Service Token JWT (no `email`, `common_name === LOR_CF_ACCESS_SERVICE_ID`) is allowed ONLY on `/device/*` (except `/device/whatsapp-backup`) and `/ingest`, and strictly refused (`403`) on UI and `/lab/`.
- [x] `scripts/serve.mjs` keeps `:3848` strictly for Tailscale Serve (`Tailscale-User-Login === LOR_OWNER_LOGIN`, never trusting Cloudflare headers, refusing `/device/whatsapp-backup` with `403`) and binds a separate Cloudflare listener on `127.0.0.1:LOR_CF_PORT` (default `3851`, active when `LOR_CF_ACCESS_TEAM` and `LOR_CF_ACCESS_AUD` are set) that NEVER trusts `Tailscale-User-Login`, returns `404` for `/api/*`, and unconditionally returns `403` for `/device/whatsapp-backup`.
- [x] When `LOR_LAN_BACKUP_BIND` is set, `scripts/serve.mjs` starts a LAN-only listener (`LOR_LAN_BACKUP_BIND:LOR_LAN_BACKUP_PORT`, default `3850`) that refuses to bind without `LOR_LAN_BACKUP_TOKEN`, serves `GET /device/whatsapp-backup/health?nonce=<hex>` (requiring ≥16-char nonce and returning `{ ok: true, service: "lor-lan-backup", hmac: HMAC-SHA256(LOR_LAN_BACKUP_TOKEN, nonce) }`), accepts `POST /device/whatsapp-backup` with constant-time `Authorization: Bearer <LOR_LAN_BACKUP_TOKEN>`, and returns `404` for all other paths.
- [x] `src/server/env.ts`, `.env.example`, `AGENTS.md`, and `docs/v2-product-engineering-spec.md` document the separate listeners and env vars (`LOR_CF_PORT`, `LOR_CF_ACCESS_TEAM`, `LOR_CF_ACCESS_AUD`, `LOR_CF_ACCESS_SERVICE_ID`, `LOR_LAN_BACKUP_BIND`, `LOR_LAN_BACKUP_PORT`, `LOR_LAN_BACKUP_TOKEN`).
- [x] Unit tests prove: valid/expired/wrong-aud/wrong-email JWTs, Service Token JWT allowed on `/device/*` and refused (`403`) on web UI, `Tailscale-User-Login` refused (`403`) on `:3851`, Cloudflare JWT refused (`403`) on `:3848`, `/device/whatsapp-backup` refused (`403`) on both `:3848` and `:3851`, and LAN backup HMAC challenge-response + token auth + path restriction; `pnpm typecheck` and `pnpm test` pass.

## Scope

In: `scripts/serve.mjs`, `src/server/access.ts` (new), `src/server/env.ts`, `.env.example`, `AGENTS.md`, `docs/v2-product-engineering-spec.md`, `tests/`.
Out: Live Cloudflare Tunnel/Access account setup or editing `~/.config/life-on-rails/env` with real secrets (`lor-60nm`).

## Report

**Deploying this stops the nightly WhatsApp backup until the phone catches up.** Today the phone uploads it through Tailscale Serve (`:3848`), which now answers 403 as the Done when asks. It arrives again once the phone signs its upload to the LAN listener (lor-8lf8) and the LAN env is set (lor-60nm). Hold the deploy for those, or accept the gap.

**The third Done when line is met as the human ruling of 2026-12-04 rewrote it, not as written.** The upload is authenticated by `X-Lor-Backup-Ts` and `X-Lor-Backup-Sig = HMAC-SHA256(token, ts + ":" + Content-Length)`, as `notes.md` and `architecture.md` say. `Authorization: Bearer <token>` is refused with a 401.

What changed:

- `src/server/access.ts` (new) holds the three checks. `tailscaleGate` is `:3848`, `cloudflareGate` with `accessVerifier` is `:3851`, `lanBackup` is `:3850`. It imports only `node:` builtins, so `scripts/serve.mjs` loads it directly through Node's type stripping (the unit's Node 22.20 does this without a flag).
- `scripts/serve.mjs` binds the Cloudflare listener when `LOR_CF_ACCESS_TEAM` and `LOR_CF_ACCESS_AUD` are set, and the LAN listener when `LOR_LAN_BACKUP_BIND` is set. A bad team name, or a missing or short token, logs an error and leaves that one listener unbound; the rest of LoR starts.
- `scripts/ui-server.sh` blanks the new variables, so the throwaway test server never binds lor-web's `:3850` or `:3851` once the real env file has them. This file is outside the item's stated scope.
- `src/server/env.ts`, `.env.example`, `AGENTS.md` and the spec describe the listeners and the seven variables.

Choices the plan left open, each on the closed side:

- With `LOR_CF_ACCESS_SERVICE_ID` unset no Service Token is accepted. `architecture.md` says "when configured", which could also be read as "any Service Token when unset".
- `LOR_LAN_BACKUP_TOKEN` must be at least 32 characters. The probe gives anyone on the home network an HMAC to guess against offline, so a short token would be recoverable.
- The backup path is refused under any spelling (case, doubled or trailing slashes, percent-encoding, and `/device/whatsapp-backup/health`) on `:3848` and `:3851`.
- `:3851` removes `Tailscale-User-Login` before the app sees the request, because `/device/state` echoes that header as the caller's login.
- `:3851` answers 403 to an unknown caller on `/api/` and 404 to a known one, the order `:3848` already used.
- An unknown `kid` refetches the keys at most once in 10 seconds. A failed fetch keeps the keys already held and refuses the token.

One weakness in the ruled protocol, written into the spec and the code: the upload signature covers the timestamp and the length, not the body. Someone on the home network who records a signed upload can send a different body of the same length within 5 minutes. It would replace that night's file and then fail to decrypt.

Not done: the port lists that keep test tools off lor-web (`verify.mjs`, `shots.mjs`, `ui-check.mjs`, `ui-dev.sh`, `cli/lor.mjs`) still name 3847 to 3849 only. Both new ports refuse an unauthenticated caller, so a tool pointed at them by mistake reads nothing.

Checks:

- `pnpm typecheck` passes. A fresh worktree has no `src/routeTree.gen.ts` (gitignored), so I copied the main checkout's; the routes are identical.
- `pnpm test` passes: 29 files, 277 tests. `tests/access.test.ts` adds 40, covering every case the last Done when line lists, both as direct calls and over real sockets through srvx.
- Smoke test of the built `scripts/serve.mjs` on the test database, on spare ports (3867, 3868, 3871, 3870) under the unit's Node: all four listeners bound; `:3868` gave the owner 200 on `/` and `/device/state`, 404 on `/api/`, 403 on the backup; `:3871` gave 403 to no token, a Tailscale login, a junk token and the backup; `:3870` answered the probe with the HMAC `openssl` computes, 404 on `/`, `/health` and `/device/state`, 401 to a bearer, 403 to a wrong signature, and stored a signed 200,000-byte upload as `msgstore.db.crypt15`. A valid Access token was not tried against the real server: that needs the live Cloudflare account (lor-60nm).

### Round 2 fixes (lead takeover for 3 small review findings from `1-cjhv.md`)
- Finding 1: Added `assertLanBind` in `src/server/access.ts` and called it in `scripts/serve.mjs` to refuse wildcard bind addresses (`0.0.0.0`, `::`, `*`, etc.) on `LOR_LAN_BACKUP_BIND` so Tailscale is never bound; updated `.env.example`.
- Finding 2: Narrowed `isDevicePath` in `src/server/access.ts` to match `/device/*` and exact `/ingest` only (refusing `/ingest/*` descendants with `403` before downstream handlers run).
- Finding 3: Added `JWKS_MAX_AGE_MS` (1 hour) cache lifetime in `accessVerifier`, refreshing on expiry even for known `kid`s and failing closed if refresh fails once expired.
- Re-ran `pnpm typecheck` and `pnpm test tests/access.test.ts` (42/42 passing).

### Responses

2-3n6b.1: fixed in 8c2bd14e
3-6ta0.2: fixed in 27cfe0d5
