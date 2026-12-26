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

The six tables the December reset left behind are gone: `money_item`, `money_account`, `money_txn`, `tag`, `intent_tag` and `proposal`. No code has read or written them since, and the one place that still names `proposal` is a holdover in time-block undo.

## Ready for review

The lead completes this list when lor-scul is merged. What the mission's Outcome needs from it:

- [ ] Before the drop, each of the six tables holds the rows the dump of lor-7gr5 holds: the same count and hash. If one does not, stop and say so.
- [ ] A migration drops the six tables, and the foreign key from `commitment.proposal_id` with `proposal`. The column `commitment.proposal_id` stays.
- [ ] Their declarations leave `src/db/schema.ts`, and the `proposal` lines leave `src/server/attribution/blocks.ts` (the snapshot's `proposals` and the insert that restores them).
- [ ] Undoing a time-block change still restores the block, its commitments, its links and its inference, including from a snapshot that was saved with `proposals` in it.
- [ ] `docs/v2-product-engineering-spec.md` ("Historical tables and columns") and the rule in `AGENTS.md` about removed features' tables say what is gone and what stays: `score_snapshot` and the retired columns stay.
- [ ] `pnpm typecheck`, `pnpm test` and `pnpm test:db:fast` pass.

## Scope

- One migration, `src/db/schema.ts`, `src/server/attribution/blocks.ts`, their tests, the spec, `AGENTS.md`, and the deploy.
- Out: `score_snapshot`, `intent.google_task_id`, `intent.completion_weight`, `intent.goal_mix`, the column `commitment.proposal_id`, and the work queue's proposals in `assistant_work`, which are a live feature with the same word.
