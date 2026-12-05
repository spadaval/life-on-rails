---
schema: atelier.item
schema_version: 3
id: lor-i6wd
title: 'Phase 3a: Close T3/skill/nightly loop with project-level attribution, stale-fact audit, and <=60-char brief/wall sync'
status: building
mission: lor-5soc
labels:
- reset
- phase-3
priority: medium
blocked_by:
- lor-rn0a
- lor-syp7
- lor-tijy
implementers:
- thread:delegated-task:command%3Amcp%3A38dbc650-ac8b-4260-9185-c6d34a6b6b48%3Adelegate-task%3Abf9511a9-cf7a-4214-92c7-d4a6f908a5da
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.811919211Z
---

## Goal

Close the human–agent loop across T3 threads, `skill/SKILL.md`, `src/db/pages/agent.md`, and the TRMNL X wall display (incorporating findings from parallel spike `lor-tijy`): non-assistant T3 threads write outcomes/milestones back to LoR, the nightly instructions attribute time at the project level and maintain each active project's canonical `last_change_summary` and `next_step_summary` plus a read-only stale-fact audit on `me`/projects, and the morning brief (`splitBrief` in `src/components/format.ts`) stays synced with the wall display (`src/server/trmnl/frame.ts`) at ≤60 characters with decisions auto-flagged to `Needs you` without duplicate WhatsApp sends.

## Done when

- [ ] `skill/SKILL.md` instructs non-assistant T3 threads to write meaningful outcomes/milestones back to LoR via `lor intent set <id> --last-change "..." --next-step "..."`, `lor page`, and `lor done`.
- [ ] `src/db/pages/agent.md` (and a migration/CLI note to sync the live `agent` page) updates the nightly instructions (informed by `lor-tijy`) to: attribute time at the project level via `lor recategorize`, update each active project's `last_change_summary` and `next_step_summary`, and audit stale facts in `me` and project pages by reporting them quietly in the morning brief / `Needs you` (respecting the no-edit rule on `me`).
- [ ] An end-to-end DB/API test proves that given a project with an existing active task, recording a milestone (`--last-change`) and a new proposed step (`--next-step`) through the `lor` write path causes the `/goals` Project Card read to return that exact milestone and next step rather than an older task or routine wiki edit.
- [ ] `src/components/format.ts` (`splitBrief`) and `src/server/trmnl/frame.ts` enforce and sync a ≤60-char one-thing line between the morning brief and the TRMNL X wall display, and brief decisions flagged to `Needs you` do not trigger duplicate WhatsApp `lor:flag` sends.
- [ ] `pnpm typecheck`, `pnpm test` (`tests/trmnl`, `tests/shared/brief.test.ts`, `tests/lor-cli.test.ts`), and `pnpm test:db` pass.

## Scope

In: `skill/SKILL.md`, `src/db/pages/agent.md`, `src/components/format.ts`, `src/server/{trmnl/,channel/,api/,graph.ts}`, `cli/lor.mjs`, `tests/`.
Out: Running the live 5-day `lor-tijy` trial itself (prerequisite blocker) or live LLM nightly prompt grading (noted under mission "Not proven at code-merge time").
