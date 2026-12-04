---
schema: atelier.item
schema_version: 3
id: lor-00gq
title: 'Phase 1c: Prune Google Tasks sync, Proposal->Confirm ceremony, decay scoring, and Plaid Money'
status: approved
mission: lor-5soc
labels:
- reset
- phase-1
priority: high
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A1466f160-79ee-4cd7-b230-6c904ba9c58c
- mcp:launch:783e96e0438d0eab5d2f8dd6a76a619d0699c7dd5d338c2c4d969e81375e5623
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.598589217Z
---

## Goal

Prune dead server and web machinery settled in `docs/shaping/lor-reset.md`: remove Google Tasks one-way sync (`tasks_poll`), the `Proposal → Confirm` evening ceremony and 1–5 prompts (switching manual timer stop to commit directly to `commitment`), the decay scoring engine (`src/server/scoring/formulas.ts`, `score_snapshot`, `completion_weight`, `goal_mix`, `starving` badges), and the unlinked Plaid/Money vertical, while keeping `time_block`, `commitment`, Notes StarMap, and WhatsApp intact.

## Done when

- [x] Google Tasks sync is removed (`src/server/google/tasksSync.ts`, `googleTasks`, `tasks_poll` job, `LOR_TASKS_POLL_S`), and read-only `google_task_id` disabled-checkbox UI is removed (hiding/archiving legacy `google_task_id` rows without deleting user tasks).
- [x] `Proposal → Confirm` ceremony (`confirmDay`, overnight proposal creation, proposal accept/reject UI, evening 1–5 metric prompts, `lor confirm` in `cli/lor.mjs`, and `lor confirm` teaching in `skill/SKILL.md`) is removed; `commitment (kind = 'time_spent')` remains the single source of truth for counted hours, written directly by `stopRunningBlock` (when ≥60 s), `recategorizeBlock`, and `applyAutoRules`, while unlabelled fill blocks remain uncommitted `time_block` rows.
- [x] Decay scoring (`src/server/scoring/formulas.ts`, `src/server/scoring/recompute.ts`, `score_tick` score computation, `score_snapshot` writes, `starving` badges, and code usage of `completion_weight` / `goal_mix`) is removed and replaced with plain committed weekly-hours aggregation; `wakeSnoozed` continues to run on a scheduled job.
- [x] Plaid/Money (`src/server/money/`, `src/routes/plaid/`, `money_sync` job, Plaid env/status wiring, `tests/db/money.test.ts`) is removed cleanly without dropping historical Postgres tables.
- [x] `AGENTS.md` and `docs/v2-product-engineering-spec.md` are updated to reflect the pruned architecture and direct commitment rules; `pnpm typecheck`, `pnpm test`, and `pnpm test:db` pass.

## Scope

In: `src/server/{google,jobs,scoring,money,attribution,today.ts,graph.ts,intents.ts,status.ts,env.ts,functions,api,trmnl}`, `src/routes/{plaid,index.tsx,goals.tsx,tasks.tsx,status.tsx}`, `cli/lor.mjs`, `skill/SKILL.md`, `tests/`, `AGENTS.md`, `docs/v2-product-engineering-spec.md`.
Out: Destructive SQL `DROP TABLE` on historical personal data tables; redesigning `/goals` or Today beyond removing pruned UI (`lor-rn0a`, `lor-syp7`).

## Report

Time now counts the moment it is recorded. A stopped timer (60 s or more), a labelled block and an auto-apply rule each write the `time_spent` commitment themselves, and there is no proposal, confirm step or evening metric prompt. Goals show committed hours this week instead of a score. The Google Tasks sync and the Plaid money code are gone. No table or column is dropped.

Results, after merging `main` at 37971053 into the branch: `pnpm typecheck` clean; `pnpm test` 28 files, 256 tests passed; `pnpm test:db` 18 files, 158 tests passed. The verify skill's `today`, `goals` and `tasks` browser flows pass on the test server (:3857, `life_on_rails_test`) with no browser errors; `scripts/ui-check.mjs` now checks commitments where it checked proposals.

Decisions a reviewer should look at:

- **Migration 0015 changes data, without deleting any.** It adds nullable `time_block.rule_id` (the rule that guessed an uncommitted block's label), copies the rule from each pending proposal onto its uncommitted block, and archives every intent with a `google_task_id` that is not already archived, done ones included. Those tasks were read-only mirrors of Google; archiving hides them and keeps the rows. If done Google tasks should stay visible in the Done view, narrow that `UPDATE`.
- **Historical schema is kept.** `proposal`, `score_snapshot`, `money_*`, `intent.google_task_id`, `intent.completion_weight`, `intent.goal_mix` and `commitment.proposal_id` stay declared in `src/db/schema.ts`, so `pnpm db:generate` never emits a drop. No code reads or writes them.
- **`rule_id` replaces the proposal as the memory of a guess.** `applyAutoRules` commits ended blocks whose `rule_id` names an `auto_apply` rule with a live intent. `uncommitBlock` clears `rule_id`, so a rule does not commit the block again. A fill re-sync changes a guessed label only when it came from a rule.
- **The timer commits on every close,** including the close that a resume or a new start makes. Undoing a stop deletes that commitment first. Blocks stopped before this change and never confirmed are not committed after the fact: they stay uncommitted and can be labelled by hand.
- **`overnight_close` is removed whole,** not just its proposal step. Its block merge only tidied blocks for the confirm pass. `wakeSnoozed` now runs in an hourly `wake_snoozed` job, which replaces `score_tick`.
- **Weekly hours** live in `src/server/hours.ts`: sweep-line merge, descendants over `measures` links only, the week being today and the six local days before it, computed when `getGraph` or the wall display reads them.
- **Removed with the scorer, because only it fed them:** the starving flag and `lor graph --starving`, the "fits a goal that is behind" pick for free stretches (a free stretch still suggests a task), the calendar-confirm rate on Status, `lor score explain`, and the Weight field in the goal editor. `intent.weight` is still stored and settable through the API; nothing reads it.
- **Also removed:** `lor propose time`, `lor confirm`, `lor money`, the `/api/v1` routes behind them, the `tasks.readonly` OAuth scope, and the `LOR_SCORING_WEEKS`, `LOR_TASKS_POLL_S`, `PLAID_*` and `LOR_PLAID_POLL_S` settings. The live env file may still hold those keys; they are ignored and can be deleted by hand. The agent labels time with `lor recategorize`, and `skill/SKILL.md` teaches that.

Not done, on purpose:

- **The phone app is untouched.** The installed app requires a boolean `google` on each task in `/device` payloads (`DeviceLists.kt`), so `src/server/device.ts` still sends `google: false`. Removing the field from the app and then the server is a follow-up that needs a boat build.
- **Nothing is deployed.** Migration 0015 runs on the real database at the next `pnpm db:migrate`.
- `PRODUCT.md` and the verify skill's feature references were updated beyond the two documents the item names, because they described the removed features.

### Round 2 fixes (lead takeover for 2 regressions from 1-1qib.md)
- Finding 1: `snapshotOf` and `undoBlockChange` now preserve historical `proposal` rows referenced by pre-migration commitments during delete+undo; covered in `tests/db/undo.test.ts`.
- Finding 2: `addRule` and `deleteRule` now clear uncommitted `rule_id` guesses before deleting a replaced/removed rule so `relabel()` applies the replacement rule while preserving explicit owner choices; covered in `tests/db/fill.test.ts`.
- Verified `pnpm typecheck` and `pnpm test:db tests/db/undo.test.ts tests/db/fill.test.ts` (11/11 passing).

### Responses

1-1qib.1: fixed in a26c0d4a
1-1qib.2: fixed in a26c0d4a
2-kciv.1: fixed in af3f40b9
2-kciv.2: fixed in af3f40b9
2-kciv.3: fixed in af3f40b9
3-eeqj.4: fixed in 5a9a3657
