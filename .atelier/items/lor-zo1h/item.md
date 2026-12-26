---
schema: atelier.item
schema_version: 3
id: lor-zo1h
title: Drop the six retired tables and the proposal undo holdover
status: open
mission: lor-a2s1
labels: []
priority: medium
blocked_by:
- lor-ies9
- lor-7gr5
- lor-scul
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-26T07:05:48.686Z
---

## Goal

The six tables the December reset left behind are gone: `money_item`, `money_account`, `money_txn`, `tag`, `intent_tag` and `proposal`. No feature has used them since, and the one place that still names `proposal` is a holdover in time-block undo.

## Ready for review

The lead completes this list when lor-scul is merged and deployed. What the mission's Outcome needs from it:

- [ ] A migration drops the six tables, the foreign key from `commitment.proposal_id` with `proposal`, and the enum types `proposal_kind` and `proposal_status` (decision 6 of `.atelier/missions/lor-a2s1/decisions.md`). The column `commitment.proposal_id` stays. The migration is run on the test database only.
- [ ] Their declarations leave `src/db/schema.ts`, and the `proposal` lines leave `src/server/attribution/blocks.ts` (the snapshot's `proposals` and the insert that restores them).
- [ ] Undoing a time-block change still restores the block, its commitments, its links and its inference, including from a snapshot that was saved with `proposals` in it. `tests/db/undo.test.ts` shows it, and the report shows Today's Undo on the test server after the migration.
- [ ] `docs/v2-product-engineering-spec.md` ("Historical tables and columns") and the rule in `AGENTS.md` about removed features' tables say what is gone and what stays: `score_snapshot` and the retired columns stay.
- [ ] `pnpm typecheck`, `pnpm test` and `pnpm test:db:fast` pass.

## Scope

- One migration, `src/db/schema.ts`, `src/server/attribution/blocks.ts`, their tests, the spec and `AGENTS.md`.
- Out: the live database and deploying, which are the lead's after the merge (mission.md, "Deploying a drop"); `score_snapshot`, `intent.google_task_id`, `intent.completion_weight`, `intent.goal_mix`, the column `commitment.proposal_id`, and the work queue's proposals in `assistant_work`, which are a live feature with the same word.
