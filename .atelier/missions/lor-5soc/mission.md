---
schema: atelier.mission
schema_version: 3
id: lor-5soc
title: 'Life on Rails reset: connectivity, pruning, unified Goals & Today, agent loop & unified Android'
status: open
labels:
- reset
lead: mcp:launch:783e96e0438d0eab5d2f8dd6a76a619d0699c7dd5d338c2c4d969e81375e5623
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
  - Each ingress proxy has its own fail-closed listener: Tailscale Serve keeps `127.0.0.1:3848` (accepting only `Tailscale-User-Login`, and refusing `/device/whatsapp-backup` with `403`), and Cloudflare Tunnel gets its own `127.0.0.1:3851` listener (accepting only verified Cloudflare Access `Cf-Access-Jwt-Assertion` RS256 JWTs — owner `email` for web UI/lab, or scoped Service Token `common_name` for `/device/*` and `/ingest` only; never trusting `Tailscale-User-Login`, never accepting `/api/*` or `/device/whatsapp-backup`).
  - A dedicated LAN-only token-authenticated listener (`LOR_LAN_BACKUP_BIND:3850`) exposes an HMAC-SHA256 challenge-response health probe (`GET /device/whatsapp-backup/health?nonce=...`) and accepts `POST /device/whatsapp-backup` on home Wi-Fi only (never over Cloudflare or cellular).
  - The Android app sends Cloudflare Access Service Token headers strictly to its HTTPS Cloudflare `baseUrl`, binds WhatsApp `crypt15` uploads to the active unmetered Wi-Fi `Network` after verifying the home server's HMAC challenge-response (never sending the bearer token or backup bytes on foreign Wi-Fi or cellular), exposes the connectivity settings on the existing Settings screen so Phase 1 live cutover (`lor-60nm`) can happen immediately, and reconnects/flushes on network change.
  - Dead weight is removed: Google Tasks sync (`tasks_poll`), `Proposal → Confirm` ceremony (`confirmDay`, evening 1–5 prompts, `lor confirm`), decay scoring engine (`src/server/scoring/formulas.ts`, `score_snapshot`, `completion_weight`, `goal_mix`, `starving` badges), Plaid/Money vertical, 2D sparse wrapping grid, Minimap, Edit mode, the 4 rejected `lor-2803` concepts (`prototype/dashboard`, `docs/design/lab/compare`, concept-switcher kit), and superseded Atelier plans (`lor-ncpw`, `lor-2803`, `lor-l9a7`, and conflicting loose items named in `lor-xs1y`). `android/homecore` browser lab stays, slimmed down.
- **Phase 2 — Unified Goals & Projects + Honest Today:**
  - `/tasks` merges into `/goals` around Project Cards (wiki outcome + last concrete change + one concrete next action + plain weekly hours or `"No data yet"`) plus a plain One-offs/Admin lane; `/tasks` leaves the top-level rail. No completion pie charts.
  - Time counts strictly from `commitment (kind = 'time_spent')`, written directly by stopped manual timers (≥60s), `recategorizeBlock` (owner or nightly agent), and `auto_apply` rules; uncommitted fill blocks stay grey until labelled.
  - Today shows honest facts: hours this week (or `"No data yet"`), last touched, seeded non-goal categories (`Work`, `Sleep`, `Leisure`, `Admin`), passive sensor evidence on habits, and one consolidated manual Start/Stop/Switch timer.
- **Phase 3 — Human–Agent Loop & Unified Android:**
  - `skill/SKILL.md` instructs non-assistant T3 threads to write meaningful outcomes/milestones back to LoR; `src/db/pages/agent.md` (the nightly instructions, informed by `lor-tijy`) attributes time at the project level, updates each active project's canonical `last_change_summary` and `next_step_summary` (proven end-to-end to render on `/goals` Project Cards), audits stale facts in `me` (reporting them quietly in the brief/`Needs you` without violating the no-edit rule on `me`) and project pages, and keeps the morning brief (`splitBrief` in `src/components/format.ts`) and TRMNL X wall display (`src/server/trmnl/frame.ts`) synced at ≤60 chars (auto-flagging decisions to `Needs you` without duplicate WhatsApp pings).
  - The Android app and 3-surface launcher (Agent/LoR left, Home center, Drawer up) are unified using `DESIGN.md` tokens across split, independently verified items: one Settings screen & Pairing card (dropping `DashboardScreen.kt` and user-facing `T3DebugScreen.kt`) + one consolidated manual timer; default left panel with LoR content (`Needs you` + `Today / Next actions`) + native quick capture + swipe-down notification shade; and `Approve`/`Deny` action buttons on T3 Live Update notifications.

## Success criteria

- `phase1-connectivity`: Unit tests prove `:3851` accepts valid Cloudflare Access owner JWTs (web + device) and scoped Service Token JWTs (`/device/*` and `/ingest` only — strictly refusing web UI with `403`), rejects `Tailscale-User-Login` on `:3851` (`403`), rejects Cloudflare JWTs on `:3848` (`403`), refuses `/device/whatsapp-backup` on `:3851` (`403`), and the LAN backup listener exposes its health probe and accepts only token-authenticated `POST /device/whatsapp-backup` (`pnpm test`, `pnpm typecheck`). Kotlin unit tests prove `CF-Access-*` headers are scoped strictly to `baseUrl`, and WhatsApp backup binds to Wi-Fi and aborts before sending bearer token or backup bytes when the home-server probe fails or network is metered/changed (`android/boat-build.sh`).
- `phase1-pruning`: `pnpm typecheck`, `pnpm test`, `pnpm test:db`, `:homecore:wasmJsNodeTest`, and `android/boat-build.sh` pass with Google Tasks sync, `Proposal → Confirm`, decay scoring, Plaid/Money, 2D sparse grid, Minimap, Edit mode, and the 4 rejected `lor-2803` concepts removed; superseded missions (`lor-ncpw`, `lor-2803`, `lor-l9a7`) and conflicting loose items are dropped/closed in Atelier.
- `phase2-web`: `pnpm typecheck`, `pnpm test`, `pnpm test:db`, and `.claude/skills/verify-lor/verify.mjs` (updated for unified `/goals` and honest Today) confirm `/goals` renders Project Cards + One-offs/Admin (no `/tasks` in top rail, no pie charts) and Today renders committed weekly hours / `"No data yet"`, seeded non-goal categories (`Work`, `Sleep`, `Leisure`, `Admin`), passive habit evidence, and one Start/Stop/Switch timer.
- `phase3-loop`: Automated DB/API/unit tests (`pnpm test`, `pnpm test:db`) prove: (1) recording a project milestone (`--last-change`) and proposed next step (`--next-step`) on a project with an existing task updates what `/goals` Project Cards return, and (2) `splitBrief` + `tests/trmnl/frame.test.ts` enforce ≤60-char brief/wall sync and quiet `Needs you` flagging without duplicate WhatsApp sends.
- `phase3-android`: `android/boat-build.sh`, `:homecore:wasmJsNodeTest`, and emulator verification on `T3_Phone_API35` via `verify-lor` + T3 device tools (including screenshots checked against `DESIGN.md` tokens) confirm the unified Settings/Pairing + timer, 3-surface launcher with default LoR left panel + native capture + swipe-down shade, and T3 Live Update `Approve`/`Deny` actions.
- **Not proven at code-merge time:**
  - Live Cloudflare Tunnel + Zero Trust Access account/domain setup and Phase 1 Fold connectivity install (`lor-60nm`, `needs-human`, runnable right after Phase 1a/1b).
  - Final unified APK install on Sumeet's real Fold (`lor-ancv`, `needs-human`).
  - Live LLM prompt quality of `src/db/pages/agent.md` nightly runs (verified on live runs after cutover; deterministic write/read contracts are covered by `phase3-loop`).

## Scope

**Phase 1 (Connectivity & Pruning):**
- `lor-j3py` — Server: separate Cloudflare Access listener (`:3851`) + LAN-only WhatsApp backup listener (`:3850`) + `AGENTS.md`/spec updates
- `lor-8lf8` — Android: Cloudflare Service Token headers scoped to `baseUrl`, Wi-Fi-bound home-probed LAN WhatsApp backup, Settings fields for Phase 1 cutover, reconnect-on-network-change
- `lor-60nm` (`needs-human`, blocked by `lor-j3py`, `lor-8lf8`) — Phase 1 live cutover: Cloudflare Tunnel/Access credentials, `lor-web` deploy, Fold connectivity build
- `lor-00gq` — Prune Google Tasks sync, `Proposal → Confirm`, decay scoring (`completion_weight`, `goal_mix`), Plaid/Money; direct commitment rules + `skill/SKILL.md`/`AGENTS.md`/spec updates
- `lor-xs1y` — Prune 4 rejected `lor-2803` concepts, 2D sparse grid, Minimap, Edit mode; slim `android/homecore` browser lab; retire superseded Atelier missions (`lor-ncpw`, `lor-2803`, `lor-l9a7`) and conflicting loose items

**Phase 2 (Unified Goals & Projects + Honest Today):**
- `lor-rn0a` — Merge `/tasks` into `/goals` around Project Cards (`last_change_summary` / `next_step_summary` schema + read) and One-offs/Admin lane; update `scripts/ui-check.mjs` & `verify-lor`
- `lor-syp7` — Honest Today: committed weekly hours / `"No data yet"`, seeded non-goal categories (`Work`, `Sleep`, `Leisure`, `Admin`), passive habit evidence, consolidated web manual timer

**Phase 3 (Human–Agent Loop & Unified Android):**
- `lor-i6wd` (blocked by `lor-rn0a`, `lor-syp7`, `lor-tijy`, `lor-uxcl`) — Close T3/`skill/SKILL.md`/`src/db/pages/agent.md` nightly loop + end-to-end Project Card update check + ≤60-char brief/wall sync
- `lor-0mxp` — Phase 3b-1: Unified Android Settings, Pairing card, consolidated timer, removal of `DashboardScreen` & `T3DebugScreen`
- `lor-b16x` — Phase 3b-2: 3-surface launcher default LoR left panel, native quick capture, swipe-down notification shade
- `lor-kd3j` — Phase 3b-3: T3 Live Update notification `Approve`/`Deny` action buttons
- `lor-ancv` (`needs-human`, blocked by `lor-b16x`, `lor-kd3j`, `lor-60nm`) — Phase 3 live cutover: install unified Android build on Sumeet's Fold

**Explicitly out of scope (No-Gos from `docs/shaping/lor-reset.md`):**
- Removing `/notes` StarMap graph view or WhatsApp channel / `crypt15` import (kept backbone).
- Routing WhatsApp `crypt15` backups over Cloudflare or cellular.
- Re-introducing `Proposal → Confirm`, decayed `%` scores, one-way Google Tasks import, 2D sparse grid/Minimap/`lor-ncpw` web editor, completion pie charts, or new speculative verticals.
- Running parallel spike `lor-tijy` (already running in another thread; `lor-i6wd` waits on it).

## Authority

- **Human-only:** Cloudflare account/domain/Access setup and secrets (`LOR_CF_*`, `LOR_LAN_BACKUP_*`, tunnel token), restarting/deploying production `lor-web` with new env config (`lor-60nm`), installing APKs onto Sumeet's real Fold (`lor-60nm`, `lor-ancv`), destructive `DROP TABLE` on historical Postgres tables with live personal data, and changing any Explicit No-Go in `docs/shaping/lor-reset.md`.
- **Agent-owned:** All code, migrations (additive only), tests, `AGENTS.md`/`docs/v2-product-engineering-spec.md`/`skill/SKILL.md`/`src/db/pages/agent.md` updates, retiring conflicting Atelier records, `boat-build.sh` builds, and emulator verification on `T3_Phone_API35` via `verify-lor`.

## Result
