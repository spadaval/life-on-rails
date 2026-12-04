---
schema: atelier.item
schema_version: 3
id: lor-00gq
title: 'Phase 1c: Prune Google Tasks sync, Proposal->Confirm ceremony, decay scoring, and Plaid Money'
status: building
mission: lor-5soc
labels:
- reset
- phase-1
priority: high
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A1466f160-79ee-4cd7-b230-6c904ba9c58c
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.598589217Z
---

## Goal

Prune dead server and web machinery settled in `docs/shaping/lor-reset.md`: remove Google Tasks one-way sync (`tasks_poll`), the `Proposal → Confirm` evening ceremony and 1–5 prompts (switching manual timer stop to commit directly to `commitment`), the decay scoring engine (`src/server/scoring/formulas.ts`, `score_snapshot`, `completion_weight`, `goal_mix`, `starving` badges), and the unlinked Plaid/Money vertical, while keeping `time_block`, `commitment`, Notes StarMap, and WhatsApp intact.

## Done when

- [ ] Google Tasks sync is removed (`src/server/google/tasksSync.ts`, `googleTasks`, `tasks_poll` job, `LOR_TASKS_POLL_S`), and read-only `google_task_id` disabled-checkbox UI is removed (hiding/archiving legacy `google_task_id` rows without deleting user tasks).
- [ ] `Proposal → Confirm` ceremony (`confirmDay`, overnight proposal creation, proposal accept/reject UI, evening 1–5 metric prompts, `lor confirm` in `cli/lor.mjs`, and `lor confirm` teaching in `skill/SKILL.md`) is removed; `commitment (kind = 'time_spent')` remains the single source of truth for counted hours, written directly by `stopRunningBlock` (when ≥60 s), `recategorizeBlock`, and `applyAutoRules`, while unlabelled fill blocks remain uncommitted `time_block` rows.
- [ ] Decay scoring (`src/server/scoring/formulas.ts`, `src/server/scoring/recompute.ts`, `score_tick` score computation, `score_snapshot` writes, `starving` badges, and code usage of `completion_weight` / `goal_mix`) is removed and replaced with plain committed weekly-hours aggregation; `wakeSnoozed` continues to run on a scheduled job.
- [ ] Plaid/Money (`src/server/money/`, `src/routes/plaid/`, `money_sync` job, Plaid env/status wiring, `tests/db/money.test.ts`) is removed cleanly without dropping historical Postgres tables.
- [ ] `AGENTS.md` and `docs/v2-product-engineering-spec.md` are updated to reflect the pruned architecture and direct commitment rules; `pnpm typecheck`, `pnpm test`, and `pnpm test:db` pass.

## Scope

In: `src/server/{google,jobs,scoring,money,attribution,today.ts,graph.ts,intents.ts,status.ts,env.ts,functions,api,trmnl}`, `src/routes/{plaid,index.tsx,goals.tsx,tasks.tsx,status.tsx}`, `cli/lor.mjs`, `skill/SKILL.md`, `tests/`, `AGENTS.md`, `docs/v2-product-engineering-spec.md`.
Out: Destructive SQL `DROP TABLE` on historical personal data tables; redesigning `/goals` or Today beyond removing pruned UI (`lor-rn0a`, `lor-syp7`).
