---
schema: atelier.item
schema_version: 3
id: lor-i6wd
title: 'Phase 3a: Close T3/skill/nightly loop with project-level attribution, stale-fact audit, and <=60-char brief/wall sync'
status: open
mission: lor-5soc
labels:
- reset
- phase-3
priority: medium
blocked_by:
- lor-rn0a
- lor-syp7
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.811919211Z
---

## Goal

Close the human–agent loop across T3 threads, `skill/SKILL.md`, the nightly runner, and the TRMNL X wall display (incorporating findings from parallel spike `lor-tijy` once ready): non-assistant T3 threads write outcomes/milestones back to LoR, the nightly run attributes time at the project level and maintains each active project's last concrete change + proposed next step + stale-fact audit on `me`/projects, and the morning brief stays synced with the wall display at ≤60 characters with decisions auto-flagged to `Needs you`.

## Done when

- [ ] `skill/SKILL.md` instructs non-assistant T3 threads to write meaningful outcomes/milestones back to LoR (and documents the pruned/reset CLI & workflows).
- [ ] Nightly runner prompts/scripts (`runner/`) attribute time at the project level (incorporating `lor-tijy` findings if available), update each active project's last concrete change and proposed next action, and run a stale-fact audit on `me` and project wiki pages.
- [ ] Morning brief and TRMNL X wall display (`src/shared/brief.ts`, `src/server/trmnl/frame.ts`, `src/server/api/`) enforce and sync a ≤60-char one-thing line, and auto-flag brief decisions to `Needs you` without sending duplicate WhatsApp flag messages.
- [ ] `pnpm typecheck`, `pnpm test` (`tests/trmnl`, `tests/shared/brief.test.ts`, `tests/lor-cli.test.ts`), and `pnpm test:db` pass.

## Scope

In: `skill/SKILL.md`, `runner/`, `src/shared/brief.ts`, `src/server/{trmnl/,channel/,api/}`, `cli/lor.mjs`, `tests/`.
Out: Running the live 5-day `lor-tijy` trial itself (already running in parallel).
