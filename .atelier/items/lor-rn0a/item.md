---
schema: atelier.item
schema_version: 3
id: lor-rn0a
title: 'Phase 2a: Unified Goals & Projects workspace merging /tasks into /goals around Project Cards and One-offs/Admin'
status: in_review
mission: lor-5soc
labels:
- reset
- phase-2
- dashboard
priority: high
blocked_by:
- lor-00gq
implementers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A632c2acb-0346-4a58-aee8-86f5425287cc
- mcp:launch:783e96e0438d0eab5d2f8dd6a76a619d0699c7dd5d338c2c4d969e81375e5623
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.710503239Z
---

## Goal

Merge `/tasks` into `/goals` around crisp **Project Cards** (outcome from linked wiki page, canonical `last_change_summary` / `next_step_summary` with read fallbacks, one concrete next action, and committed weekly hours or `"No data yet"`) plus a plain **One-offs / Admin** lane, dropping `/tasks` from the top-level navigation rail and removing the old 14-control filter bar and empty 440px side inspector.

## Done when

- [x] Additive Drizzle migration adds nullable `last_change_summary`, `last_change_at`, and `next_step_summary` columns on `intent`, exposed via API/CLI (`lor intent set <id> --last-change "..." --next-step "..."`) and UI.
- [x] `/goals` renders Goals with Project Cards (wiki outcome summary, `last_change_summary` else latest done task/committed block, `next_step_summary` else top active task with quick-complete + inline add, committed hours this week or `"No data yet"` — no completion pie charts) and a separate plain One-offs / Admin lane, plus calm `Needs you` and `With the agent` visibility and `Reset Visibility`.
- [x] Top-level rail (`src/routes/__root.tsx`) removes `/tasks`; navigating to `/tasks` redirects cleanly to `/goals`; global `q` quick-add modal works from anywhere; `scripts/ui-check.mjs` and `.claude/skills/verify-lor/` are updated for the unified `/goals` flow.
- [x] `pnpm typecheck`, `pnpm test`, `pnpm test:db`, and `verify-lor` screen checks pass.

## Scope

In: `src/db/schema.ts`, `drizzle/`, `src/routes/{__root.tsx,goals.tsx,tasks.tsx}`, `src/components/`, `src/server/{graph.ts,intents.ts,functions/,api/}`, `cli/lor.mjs`, `scripts/ui-check.mjs`, `.claude/skills/verify-lor/`, `tests/`.
Out: Today screen redesign (`lor-syp7`), Notes StarMap graph view (kept untouched).

## Report

`/goals` now holds the tasks, and `/tasks` is a redirect. Branch `lor-rn0a`.

**What changed**

- Migration `drizzle/0016_free_psylocke.sql` adds nullable `last_change_summary`, `last_change_at` and `next_step_summary` to `intent`. `updateIntent` writes them (`lastChangeSummary`, `nextStepSummary`; blank clears; a new last-change sentence stamps `last_change_at`). They are set by `POST /api/v1/intents/<id>/set`, by `lor intent set <id> --last-change "..." --next-step "..."` (`off` clears one), and by Edit on a project card or the fields in the project's side panel.
- `getProjectCards` in `src/server/graph.ts` builds each project's card: the outcome (first paragraph of the page linked by `page.intent_id`), the last change (the written sentence, else the newer of the task finished last and the last committed `time_spent`), the next step (the written sentence, else the first open task: the owner's before the agent's, flagged first, then by due date), and the open task ids. `GET /graph` returns `cards`, and `lor graph` prints "last change" and "next step" under each project.
- `src/routes/goals.tsx` is rewritten: Needs you (only when a task is flagged), each goal with its project cards and habit rows, One-offs / Admin, With the agent (only when it has tasks), and a foot with New goal, "Show later, paused and done" and Reset visibility. The side column exists only while a goal, project, habit or task is open. The old filter bar, tabs, bulk bar, inline quick add and the empty inspector are gone. `TaskPanel` moved to `src/components/TaskPanel.tsx` unchanged.
- The rail has no Tasks item. `/tasks` redirects to `/goals` and keeps `id=`, so old task links open the task. Links on Today, People and Search point at `/goals?id=`.
- `scripts/ui-check.mjs`: the `tasks` flow is removed and the `goals` flow rewritten (41 checks); `clock` and `today` follow the new links. `verify.mjs`, the skill's `SKILL.md`, `references/features/goals.md` (rewritten; `tasks.md` deleted), `shots/dashboard.json`, `seeds/demo/README.md`, `DESIGN.md`, `skill/SKILL.md` and the spec's screen table are updated.

**Decisions worth a reviewer's eye**

- A goal or project with no committed hours reads "No data yet" (with the target beside it for a goal), never "0 / 6h", and draws no meter. The brief asks for this on the card; I applied it to goals too, for the same reason.
- A written next step has a checkbox: ticking it makes it the last change and clears the next step (`completeNextStep`). Without that, a written step could only be cleared through Edit.
- A written next step hides the project's first task on the card; the card then counts all open tasks ("3 open tasks"), and the side panel lists them.
- A flagged task shows in Needs you and also in its own place (its card or One-offs / Admin), so it does not vanish from its project.
- Tasks under a goal or habit but under no project go to One-offs / Admin, labelled with what they count toward.
- The keyboard list navigation (`j`/`k`/`x`/`d`) and the bulk bar went with the old list. `bulkTasksFn` stays, since the task panel and Bring back use it.
- The rail's open-task count went with the Tasks item, and `getShellFn` no longer counts tasks. The page head on Goals carries the count.
- Fixed on the way: the old Reset visibility notice was set and cleared in the same tick, so it never showed. `act` now takes the sentence the write returns.

**Not done**

- The demo seed sets no `last_change_summary` or `next_step_summary`, so the shot catalogue shows only the fallbacks. The `goals` flow covers the written ones.
- The Android app still has its own Tasks tab reading `/device/tasks`; that is lor-0mxp's and lor-b16x's.

**Checks**

- `pnpm typecheck`: clean.
- `pnpm test`: 29 files, 263 tests pass (7 new in `tests/graph/projectCards.test.ts`).
- `pnpm test:db`: 19 files, 163 tests pass (3 new in `tests/db/projectCards.test.ts`).
- verify-lor on `:3857`: `screen goals` 41 checks ok, `screen today` 65 ok, `screen people`, `screen notes` and `screen clock` ok, no browser errors. Evidence in `/tmp/lor-verify/t3-102a4cf2-f9874593fc71c900/` (`goals/`, `today/`, `demo/goals.png` on the demo set, `redirect/tasks.png`).


### Round 2 fixes (lead takeover for 4 findings from 1-3lqw.md)
- 1-3lqw.1: `getProjectCards` selects only `status === "active"` tasks for the `next_step` fallback while keeping waiting tasks in `card.tasks`.
- 1-3lqw.2: `completeNextStep` accepts `expectedText` and performs a single conditional SQL update refusing stale clicks; `goals.tsx` passes `next.text`.
- 1-3lqw.3: `updateIntent` preserves omitted summary columns in SQL (`CASE WHEN`) and `StepFields` submits only edited fields.
- 1-3lqw.4: `act` returns `Promise<boolean>` so `StepFields` stays open and `AddTask` keeps its draft when a save/add fails.
- Verified `pnpm typecheck` and `pnpm test:db tests/db/projectCards.test.ts` (4/4 passing).

### Responses

1-3lqw.1: fixed in 2f729a40
1-3lqw.2: fixed in 2f729a40
1-3lqw.3: fixed in 2f729a40
1-3lqw.4: fixed in 2f729a40
2-rq0l.3: fixed in ddc46596
2-rq0l.5: fixed in ddc46596
