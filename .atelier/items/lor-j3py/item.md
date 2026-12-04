---
schema: atelier.item
schema_version: 3
id: lor-j3py
title: 'Phase 1a: Cloudflare Access verification and LAN-only WhatsApp backup listener'
status: open
mission: lor-5soc
labels:
- reset
- phase-1
priority: high
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.478305211Z
---

## Goal

Replace the Tailscale-only boundary on LoR's non-loopback listener (`:3848`) with Cloudflare Access verification (web Google SSO JWT + Android Service Token for `/device/*` and `/ingest`, keeping Tailscale login fallback during transition), and add a dedicated LAN-only token-authenticated listener for `POST /device/whatsapp-backup` so WhatsApp `crypt15` databases never traverse Cloudflare's edge.

## Done when

- [ ] A pure auth verification module (`src/server/access.ts` or similar) verifies Cloudflare Access `Cf-Access-Jwt-Assertion` RS256 JWTs against the team JWKS (`aud`, `iss`, `exp`, `nbf`, and `email` vs `LOR_OWNER_LOGIN`) with in-memory key caching and rotation retry, and verifies `CF-Access-Client-Id` / `CF-Access-Client-Secret` via constant-time compare for `/device/*` and `/ingest`.
- [ ] `scripts/serve.mjs` applies the Access verifier on `:3848` (retaining `Tailscale-User-Login` fallback when `LOR_OWNER_LOGIN` is set), blocks `/api/*` (`404`), and unconditionally refuses `/device/whatsapp-backup` (`403`) on `:3848`.
- [ ] When `LOR_LAN_BACKUP_BIND` is set, `scripts/serve.mjs` starts a LAN-only listener (`LOR_LAN_BACKUP_BIND:LOR_LAN_BACKUP_PORT`, default `3850`) that requires `LOR_LAN_BACKUP_TOKEN` (exiting/refusing to bind without it), accepts only `POST /device/whatsapp-backup` with `Authorization: Bearer <token>` (constant-time compare), and returns `404` for all other paths.
- [ ] `src/server/env.ts`, `.env.example`, and `docs/v2-product-engineering-spec.md` document the new env vars (`LOR_CF_ACCESS_TEAM`, `LOR_CF_ACCESS_AUD`, `LOR_CF_ACCESS_SERVICE_ID`, `LOR_CF_ACCESS_SERVICE_SECRET`, `LOR_LAN_BACKUP_BIND`, `LOR_LAN_BACKUP_PORT`, `LOR_LAN_BACKUP_TOKEN`).
- [ ] Unit tests cover valid/expired/wrong-aud/wrong-email JWTs, valid/invalid Service Tokens, refusal of `/device/whatsapp-backup` on `:3848`, and LAN backup listener auth + path restriction; `pnpm typecheck` and `pnpm test` pass.

## Scope

In: `scripts/serve.mjs`, `src/server/access.ts` (new), `src/server/env.ts`, `.env.example`, `docs/v2-product-engineering-spec.md`, `tests/`.
Out: Live Cloudflare Tunnel/Access account setup or editing `~/.config/life-on-rails/env` with real secrets (tracked in `lor-60nm`).
