---
schema: atelier.item
schema_version: 3
id: lor-rn0a
title: 'Phase 2a: Unified Goals & Projects workspace merging /tasks into /goals around Project Cards and One-offs/Admin'
status: open
mission: lor-5soc
labels:
- reset
- phase-2
- dashboard
priority: high
blocked_by:
- lor-00gq
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.710503239Z
---

## Goal

Merge `/tasks` into `/goals` around crisp **Project Cards** (outcome from linked wiki page, canonical `last_change_summary` / `next_step_summary` with read fallbacks, one concrete next action, and committed weekly hours or `"No data yet"`) plus a plain **One-offs / Admin** lane, dropping `/tasks` from the top-level navigation rail and removing the old 14-control filter bar and empty 440px side inspector.

## Done when

- [ ] Additive Drizzle migration adds nullable `last_change_summary`, `last_change_at`, and `next_step_summary` columns on `intent`, exposed via API/CLI (`lor intent set <id> --last-change "..." --next-step "..."`) and UI.
- [ ] `/goals` renders Goals with Project Cards (wiki outcome summary, `last_change_summary` else latest done task/committed block, `next_step_summary` else top active task with quick-complete + inline add, committed hours this week or `"No data yet"` — no completion pie charts) and a separate plain One-offs / Admin lane, plus calm `Needs you` and `With the agent` visibility and `Reset Visibility`.
- [ ] Top-level rail (`src/routes/__root.tsx`) removes `/tasks`; navigating to `/tasks` redirects cleanly to `/goals`; global `q` quick-add modal works from anywhere; `scripts/ui-check.mjs` and `.claude/skills/verify-lor/` are updated for the unified `/goals` flow.
- [ ] `pnpm typecheck`, `pnpm test`, `pnpm test:db`, and `verify-lor` screen checks pass.

## Scope

In: `src/db/schema.ts`, `drizzle/`, `src/routes/{__root.tsx,goals.tsx,tasks.tsx}`, `src/components/`, `src/server/{graph.ts,intents.ts,functions/,api/}`, `cli/lor.mjs`, `scripts/ui-check.mjs`, `.claude/skills/verify-lor/`, `tests/`.
Out: Today screen redesign (`lor-syp7`), Notes StarMap graph view (kept untouched).
