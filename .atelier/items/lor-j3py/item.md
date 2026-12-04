---
schema: atelier.item
schema_version: 3
id: lor-j3py
title: 'Phase 1a: Cloudflare Access verification and LAN-only WhatsApp backup listener'
status: building
mission: lor-5soc
labels:
- reset
- phase-1
priority: high
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A174b2535-8af9-4377-8b72-59de6944b8a0
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.478305211Z
---

## Goal

Give Cloudflare Tunnel its own fail-closed listener (`127.0.0.1:3851`, separate from Tailscale Serve's `:3848`) that verifies Cloudflare Access's signed `Cf-Access-Jwt-Assertion` JWTs (owner web SSO vs. device-scoped Service Token), and add a dedicated LAN-only token-authenticated listener (`LOR_LAN_BACKUP_BIND:3850`) with a home-identity health probe for `POST /device/whatsapp-backup`.

## Done when

- [ ] A pure auth module (`src/server/access.ts`) verifies Cloudflare Access `Cf-Access-Jwt-Assertion` RS256 JWTs against `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs` JWKS (in-memory cache + rotation refresh on unknown `kid`; verifies signature, `aud`, `iss`, `exp`, `nbf`): owner user JWT (`email === LOR_OWNER_LOGIN`) is allowed on UI, `/lab/`, `/device/*` (except `/device/whatsapp-backup`), and `/ingest`; Service Token JWT (no `email`, `common_name === LOR_CF_ACCESS_SERVICE_ID`) is allowed ONLY on `/device/*` (except `/device/whatsapp-backup`) and `/ingest`, and strictly refused (`403`) on UI and `/lab/`.
- [ ] `scripts/serve.mjs` keeps `:3848` strictly for Tailscale Serve (`Tailscale-User-Login === LOR_OWNER_LOGIN`, never trusting Cloudflare headers, refusing `/device/whatsapp-backup` with `403`) and binds a separate Cloudflare listener on `127.0.0.1:LOR_CF_PORT` (default `3851`, active when `LOR_CF_ACCESS_TEAM` and `LOR_CF_ACCESS_AUD` are set) that NEVER trusts `Tailscale-User-Login`, returns `404` for `/api/*`, and unconditionally returns `403` for `/device/whatsapp-backup`.
- [ ] When `LOR_LAN_BACKUP_BIND` is set, `scripts/serve.mjs` starts a LAN-only listener (`LOR_LAN_BACKUP_BIND:LOR_LAN_BACKUP_PORT`, default `3850`) that refuses to bind without `LOR_LAN_BACKUP_TOKEN`, serves `GET /device/whatsapp-backup/health?nonce=<hex>` (requiring ≥16-char nonce and returning `{ ok: true, service: "lor-lan-backup", hmac: HMAC-SHA256(LOR_LAN_BACKUP_TOKEN, nonce) }`), accepts `POST /device/whatsapp-backup` with constant-time `Authorization: Bearer <LOR_LAN_BACKUP_TOKEN>`, and returns `404` for all other paths.
- [ ] `src/server/env.ts`, `.env.example`, `AGENTS.md`, and `docs/v2-product-engineering-spec.md` document the separate listeners and env vars (`LOR_CF_PORT`, `LOR_CF_ACCESS_TEAM`, `LOR_CF_ACCESS_AUD`, `LOR_CF_ACCESS_SERVICE_ID`, `LOR_LAN_BACKUP_BIND`, `LOR_LAN_BACKUP_PORT`, `LOR_LAN_BACKUP_TOKEN`).
- [ ] Unit tests prove: valid/expired/wrong-aud/wrong-email JWTs, Service Token JWT allowed on `/device/*` and refused (`403`) on web UI, `Tailscale-User-Login` refused (`403`) on `:3851`, Cloudflare JWT refused (`403`) on `:3848`, `/device/whatsapp-backup` refused (`403`) on both `:3848` and `:3851`, and LAN backup HMAC challenge-response + token auth + path restriction; `pnpm typecheck` and `pnpm test` pass.

## Scope

In: `scripts/serve.mjs`, `src/server/access.ts` (new), `src/server/env.ts`, `.env.example`, `AGENTS.md`, `docs/v2-product-engineering-spec.md`, `tests/`.
Out: Live Cloudflare Tunnel/Access account setup or editing `~/.config/life-on-rails/env` with real secrets (`lor-60nm`).
