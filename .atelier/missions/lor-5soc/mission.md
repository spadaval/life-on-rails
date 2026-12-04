---
schema: atelier.mission
schema_version: 3
id: lor-5soc
title: 'Life on Rails reset: connectivity, pruning, unified Goals & Today, agent loop & unified Android'
status: open
labels:
- reset
lead: null
planners:
- mcp:launch:783e96e0438d0eab5d2f8dd6a76a619d0699c7dd5d338c2c4d969e81375e5623
created_at: 2026-12-04T05:03:37.631098159Z
---

## Why

Sumeet Padavala settled the Life on Rails reset direction on 2026-12-03 in `docs/shaping/lor-reset.md` (`/shape light`). Life on Rails has grown wide before deep: Tailscale VPN conflicts with his work VPN (leaving the phone silent for days and panels broken), Google Tasks imports 55 read-only zombie items, `Proposal → Confirm` and decayed `%` scores create guilt with zero dashboard use, `/tasks` and `/goals` are split across 14 controls and an empty 440px pane, non-assistant T3 threads do not write back to LoR, and ~800 file changes went into a 2D sparse panel grid, Minimap, web layout editor (`lor-ncpw`), and 4 rejected `lor-2803` concepts while the core loop stalled.

The objective is to make Life on Rails cost less energy to live with than to abandon, closing the loop between what Sumeet intends, what actually happens, and what the agent does across his phone, desktop, wall, and memory.

## Outcome

After this mission closes (Phases 1–3 of `docs/shaping/lor-reset.md`):

- **Phase 1 — Connectivity & Pruning:**
  - LoR's non-loopback listener (`:3848`) verifies Cloudflare Access (`Cf-Access-Jwt-Assertion` for web SSO and `CF-Access-Client-Id`/`CF-Access-Client-Secret` Service Token for `/device/*`, retaining Tailscale identity while transitioning) and refuses `POST /device/whatsapp-backup`.
  - A dedicated LAN-only token-authenticated endpoint accepts `POST /device/whatsapp-backup` on home Wi-Fi only (never over Cloudflare or cellular).
  - The Android app sends Cloudflare Access Service Token headers, routes WhatsApp `crypt15` backups strictly to the LAN-only endpoint on unmetered Wi-Fi, and reconnects/flushes immediately on network change.
  - Dead weight is removed: Google Tasks sync (`tasks_poll`), `Proposal → Confirm` ceremony (`confirmDay`, evening 1–5 prompts), decay scoring engine (`src/server/scoring/formulas.ts`, `score_snapshot`, `starving` badges), Plaid/Money vertical, 2D sparse wrapping grid, Minimap, Edit mode, and the 4 rejected `lor-2803` concepts (`prototype/dashboard`, `docs/design/lab/compare`, concept-switcher kit). `android/homecore` browser lab stays, slimmed down.
- **Phase 2 — Unified Goals & Projects + Honest Today:**
  - `/tasks` merges into `/goals` around Project Cards (wiki outcome + last concrete change + one concrete next action) plus a plain One-offs/Admin lane; `/tasks` leaves the top-level rail. No completion pie charts.
  - Today shows honest facts: hours this week (or `"No data yet"`), last touched, non-goal categories (`Work`, `Sleep`, `Leisure`, `Admin`), passive sensor evidence on habits, and one consolidated manual Start/Stop/Switch timer.
- **Phase 3 — Human–Agent Loop & Unified Android:**
  - `skill/SKILL.md` instructs non-assistant T3 threads to write meaningful outcomes/milestones back to LoR; the nightly run attributes time at the project level (incorporating parallel spike `lor-tijy` results once ready), updates each active project's last concrete change and proposed next step, audits stale facts in `me` and project pages, and keeps the morning brief and TRMNL X wall display synced at ≤60 chars (auto-flagging decisions to `Needs you`).
  - The Android app and 3-surface launcher (Agent/LoR left, Home center, Drawer up) are unified: one visual language, one Settings screen, one Pairing flow (dropping user-facing `T3DebugScreen` and the `Dashboard` WebView tab), default left panel with LoR content (`Needs you` + `Today / Next actions`), native quick capture (`Task` / `Note to inbox` / `Ask agent`), swipe-down opens the notification shade, one consolidated manual timer, and `Approve`/`Deny` buttons on T3 Live Update notifications.

## Success criteria

- `phase1-connectivity`: Unit tests prove `:3848` accepts valid Cloudflare Access JWTs and Service Tokens, rejects invalid/missing credentials, refuses `/device/whatsapp-backup`, and the LAN backup listener accepts only token-authenticated `POST /device/whatsapp-backup` (`pnpm test`, `pnpm typecheck`).
- `phase1-pruning`: `pnpm typecheck`, `pnpm test`, and `pnpm test:db` pass with Google Tasks sync, `Proposal → Confirm`, decay scoring, Plaid/Money, 2D sparse grid, Minimap, Edit mode, and the 4 rejected `lor-2803` concepts removed; `android/homecore` `:homecore:wasmJsNodeTest` and `android/boat-build.sh` pass.
- `phase2-web`: `pnpm typecheck`, `pnpm test`, `pnpm test:db`, and `.claude/skills/verify-lor/verify.mjs` against the test server confirm `/goals` renders Project Cards + One-offs/Admin (no `/tasks` in top rail, no pie charts) and Today renders plain weekly hours / `"No data yet"`, non-goal categories, passive habit evidence, and one Start/Stop/Switch timer.
- `phase3-loop-and-android`: `pnpm test` (`tests/trmnl`, `tests/shared/brief.test.ts`, `tests/lor-cli.test.ts`) proves ≤60-char brief/wall sync and updated skill/nightly contracts; `android/boat-build.sh` passes and emulator verification via `verify-lor` + T3 device tools confirms the unified 3-surface launcher, default LoR left panel, native capture, unified Settings/Pairing, and Live Update actions.
- **Not proven at code-merge time (tracked in `lor-60nm`, `needs-human`):** Live Cloudflare Tunnel + Zero Trust Access account/domain configuration and installing the unified APK on Sumeet's real Fold.

## Scope

**Phase 1 (Connectivity & Pruning):**
- `lor-j3py` — Server Cloudflare Access verification + LAN-only WhatsApp backup listener
- `lor-8lf8` — Android Cloudflare Service Token, LAN-only WhatsApp backup, reconnect-on-network-change
- `lor-00gq` — Prune Google Tasks sync, `Proposal → Confirm`, decay scoring, and Plaid/Money
- `lor-xs1y` — Prune 4 rejected `lor-2803` concepts, 2D sparse grid, Minimap, Edit mode; keep and slim `android/homecore` browser lab

**Phase 2 (Unified Goals & Projects + Honest Today):**
- `lor-rn0a` — Merge `/tasks` into `/goals` around Project Cards + One-offs/Admin lane
- `lor-syp7` — Honest Today + passive habit evidence + consolidated manual timer

**Phase 3 (Human–Agent Loop & Unified Android):**
- `lor-i6wd` — Close T3/skill/nightly loop + project-level attribution + stale-fact audit + ≤60-char brief/wall sync
- `lor-0mxp` — Unified Android app & 3-surface launcher

**Human cutover:**
- `lor-60nm` (`needs-human`) — Live Cloudflare Tunnel/Access credentials and install on Sumeet's Fold

**Explicitly out of scope (No-Gos from `docs/shaping/lor-reset.md`):**
- Removing `/notes` StarMap graph view or WhatsApp channel / `crypt15` import (kept backbone).
- Routing WhatsApp `crypt15` backups over Cloudflare or cellular.
- Re-introducing `Proposal → Confirm`, decayed `%` scores, one-way Google Tasks import, 2D sparse grid/Minimap/`lor-ncpw` web editor, completion pie charts, or new speculative verticals.
- Running parallel spike `lor-tijy` (already running in another thread; `lor-i6wd` incorporates its findings if ready).

## Authority

- **Human-only:** Cloudflare account/domain/Access setup and secrets (`LOR_CF_ACCESS_*`, tunnel token), installing APKs onto Sumeet's real Fold, destructive drops of historical Postgres tables with live personal data (prefer leaving historical tables untouched or dropping only empty/unused tables with explicit care), and changing any Explicit No-Go in `docs/shaping/lor-reset.md`.
- **Agent-owned:** All code, tests, schema/API/UI refactors, `docs/v2-product-engineering-spec.md` updates, emulator verification on `T3_Phone_API35` via `verify-lor`, and `boat-build.sh` builds.

## Result
