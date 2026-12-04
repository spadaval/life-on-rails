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

Merge `/tasks` into `/goals` around crisp **Project Cards** (outcome from linked wiki page, last concrete change, one concrete next action, and plain weekly hours or `"No data yet"`) plus a plain **One-offs / Admin** lane, dropping `/tasks` from the top-level navigation rail and removing the old 14-control filter bar and empty 440px side inspector.

## Done when

- [ ] `/goals` renders Goals with Project Cards (wiki outcome summary, last concrete change, one concrete next action with quick-complete + inline add, plain hours this week or `"No data yet"` — no completion pie charts) and a separate plain One-offs / Admin lane, plus calm `Needs you` and `With the agent` visibility and `Reset Visibility`.
- [ ] Top-level rail (`src/routes/__root.tsx`) removes `/tasks`; navigating to `/tasks` redirects cleanly to `/goals`; global `q` quick-add modal works from anywhere.
- [ ] Server reads supply project card summaries efficiently; `pnpm typecheck`, `pnpm test`, `pnpm test:db`, and `verify-lor` screen checks pass.

## Scope

In: `src/routes/{__root.tsx,goals.tsx,tasks.tsx}`, `src/components/`, `src/server/{graph.ts,intents.ts,functions/}`, `tests/`.
Out: Today screen redesign (`lor-syp7`), Notes StarMap graph view (kept untouched).
