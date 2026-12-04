---
schema: atelier.item
schema_version: 3
id: lor-00gq
title: 'Phase 1c: Prune Google Tasks sync, Proposal->Confirm ceremony, decay scoring, and Plaid Money'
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
created_at: 2026-12-04T05:04:00.598589217Z
---

## Goal

Prune dead server and web machinery settled in `docs/shaping/lor-reset.md`: remove Google Tasks one-way sync (`tasks_poll`), the `Proposal → Confirm` evening ceremony and 1–5 prompts, the decay scoring engine (`src/server/scoring/formulas.ts`, `score_snapshot`, `starving` badges), and the unlinked Plaid/Money vertical, while keeping `time_block`, `commitment`, Notes StarMap, and WhatsApp intact.

## Done when

- [ ] Google Tasks sync is removed (`src/server/google/tasksSync.ts`, `googleTasks`, `tasks_poll` job, `LOR_TASKS_POLL_S`), and read-only `google_task_id` disabled-checkbox UI is removed (hiding/archiving legacy `google_task_id` rows without deleting user tasks).
- [ ] `Proposal → Confirm` ceremony (`confirmDay`, overnight proposal creation, proposal accept/reject UI) and evening 1–5 metric prompts are removed while preserving `time_block` and `commitment` (and `recategorizeBlock` / `uncommitBlock`).
- [ ] Decay scoring (`src/server/scoring/formulas.ts`, `src/server/scoring/recompute.ts`, `score_tick` score computation, `score_snapshot` writes, `starving` badges) is removed and replaced with plain weekly-hours aggregation; `wakeSnoozed` continues to run on a scheduled job.
- [ ] Plaid/Money (`src/server/money/`, `src/routes/plaid/`, `money_sync` job, Plaid env/status wiring, `tests/db/money.test.ts`) is removed cleanly without dropping historical Postgres tables.
- [ ] `docs/v2-product-engineering-spec.md` is updated to reflect the pruned architecture; `pnpm typecheck`, `pnpm test`, and `pnpm test:db` pass.

## Scope

In: `src/server/{google,jobs,scoring,money,today.ts,graph.ts,status.ts,env.ts,functions,api,trmnl}`, `src/routes/{plaid,index.tsx,goals.tsx,tasks.tsx,status.tsx}`, `cli/lor.mjs`, `tests/`, `docs/v2-product-engineering-spec.md`.
Out: Destructive SQL `DROP TABLE` on historical personal data tables; redesigning `/goals` or Today beyond removing pruned UI (handled in Phase 2 items `lor-rn0a` and `lor-syp7`).
