---
schema: atelier.review
schema_version: 3
round: 1
commit: 64b11817a5e6ee4dd03056f7c98c944731dec8cb
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A1e012d24-2cbb-4cc8-9461-d034018683f8
model: null
verdict: changes
created_at: 2026-12-19T19:34:57.268Z
---

## Summary

Checked the full diff `main...64b11817a5e6ee4dd03056f7c98c944731dec8cb` (`.atelier/items/lor-31i5/item.md`, `tests/db/mailReplay.test.ts`, `tests/db/memory.test.ts`), verified `git diff --check`, and traced the touched paths through `src/server/memory/changes.ts`, `src/server/memory/timeline.ts`, `src/server/memory/pages.ts`, `src/server/clock.ts`, `src/server/mail/effects.ts`, `src/db/seed.ts`, and `tests/db/setup.ts`.

Ran `pnpm test:db tests/db/mailReplay.test.ts tests/db/memory.test.ts` (39/39 passed) and `pnpm typecheck` (passed) against the disposable `life_on_rails_test` cluster (`PGHOST=/tmp/os-routing.6wpTxXxx/pg-system-socket`, `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`). Then reproduced the `tests/db/memory.test.ts` `changes` test body in a 200-iteration loop after `TRUNCATE` + `ensureSeed(sql)` against the same disposable database; seed pages entered `(since, until]` in 199/200 runs and `items[0].id === "topics/c"` failed in 2/200 runs. Did not re-run the rest of the 277-test DB suite since the affected tests already have blocking issues to address first.

### Sizing

- **Complexity:** low — two small test-only edits (~35 changed lines) using existing `withClock` and SQL helpers with no production changes.
- **Value:** medium — eliminates a real database-suite flake in `mailReplay.test.ts` and strengthens adjacent-window coverage for `getChanges`.
- **Risk of merging it:** medium — test-only, so it does not affect production directly, but as written it leaves a live submillisecond flake in `memory.test.ts` and drops coverage of the second receipt-filter query in `getChanges`.

The change is worth making once the two proof gaps below are closed.

## Finding 1: Critical: memory.test.ts still flakes when beforeEach seeding and createPage share a wall-clock millisecond

Recommendation: fix now

Done-when line not met: *"Keep the existing page and late observation test independent of elapsed wall time."*

In `tests/db/memory.test.ts:224-236`:
- `tests/db/setup.ts:17` runs `ensureSeed(sql)` in `beforeEach`, which inserts `agent`, `me`, `messaging-rules`, and `inbox` into `page_version` using PostgreSQL `DEFAULT now()` (microsecond precision).
- Line 225 computes `since` as `date_trunc('milliseconds', clock_timestamp()) - interval '1 ms'`. On a fast local socket connection, `ensureSeed` finishes less than 1 ms earlier, so seed pages land inside `(since, until]`.
- Contrary to the comment on line 230 (`// Set the upper bound after both microsecond-precision writes.`), `createPage` (`src/server/memory/pages.ts:172-176`) does **not** use PostgreSQL microsecond `now()` — it sets `created_at` from `clockNow()`, which truncates to whole JavaScript milliseconds (`.000` microseconds).
- Whenever `ensureSeed`'s `inbox` insert and `createPage("topics/c")` fall in the same wall-clock millisecond, `inbox.created_at` has positive microseconds while `topics/c.created_at` has `.000`, so `getChanges`' `ORDER BY at DESC` puts `"inbox"` ahead of `"topics/c"` and `expect(changes.results.find((g) => g.kind === "page")!.items[0]!.id).toBe("topics/c")` fails.

Reproduced directly against the disposable `life_on_rails_test` cluster in 200 iterations of `TRUNCATE` + `ensureSeed` + the test body: 199/200 iterations included seed pages in `changes`, and 2/200 failed with `items=["inbox","topics/c","messaging-rules","me"]` (e.g., `inbox` at `14:37:58.326151-05` vs `topics/c` at `14:37:58.326-05`, and `14:37:59.023023-05` vs `14:37:59.023-05`). Additionally, if `LOR_FAKE_NOW` is set, `createPage` writes `clockNow()` while `since`/`until` read PostgreSQL `clock_timestamp()`, placing `topics/c` outside the window.

Fix: compute `until` (`date_trunc('milliseconds', clock_timestamp()) + interval '1 ms'`) after the `INSERT INTO observation` (so `until` is strictly after both `ensureSeed` and the observation's `ingested_at`), and run `createPage` inside `withClock(until, () => createPage(...))` (updating the comment on line 230 accordingly). That puts `topics/c` strictly after every seed page and inside `(since, until]` regardless of elapsed wall time or `LOR_FAKE_NOW`.

## Finding 2: Important: mailReplay.test.ts no longer exercises getChanges' item-query receipt filter

Recommendation: fix now

`src/server/memory/changes.ts` filters out `mail_run` and `mail_effects` in two separate queries so internal receipts do not pollute either `count` or `items` / `CAP`:
1. Lines 48–52 (`sources`): aggregates `count(*)` per source.
2. Lines 54–58 (`rows`): fetches up to `CAP` items for each source returned by query 1.

Before this change, `tests/db/mailReplay.test.ts` queried one window `(Date.now() - 1000, now]` containing `mail_run`, `mail_effects`, and `log` together, so dropping the filter on either query failed `expect(change).toMatchObject({ count: 1, items: [{ id: log.id }] })`.

In the new test (`tests/db/mailReplay.test.ts:157-170`), `mail_run` and `mail_effects` sit at `cutoff`, `log` sits at `cutoff + 406 microseconds`, and `getChanges` is only called on disjoint windows:
- `first` `(cutoff - 1ms, cutoff]`: query 1 filters out both receipts and returns no `'agent'` group, so query 2 never executes for `source = 'agent'`.
- `next` `(cutoff, cutoff + 1ms]`: query 1 finds `log` and query 2 runs, but `mail_run` and `mail_effects` are already excluded by `ingested_at > cutoff` rather than by the `kind` filter.
- Third call `(cutoff + 1ms, cutoff + 2ms]`: empty.

Because `mailReplay.test.ts` is the only test in the repository covering mail-receipt filtering in `getChanges`, removing line 57 (`AND (source <> 'agent' OR coalesce(kind, '') NOT IN ('mail_run', 'mail_effects'))`) from `src/server/memory/changes.ts` would now pass the entire test suite while leaking receipts into `items` whenever a visible agent log shares a change-feed window with a receipt.

Fix: keep the three adjacent-window assertions across `cutoff` and add a spanning-window assertion covering both `cutoff` and `cutoff + 406 microseconds` — e.g. `expect(agent(await read(new Date(+cutoff - 1), new Date(+cutoff + 1)))).toMatchObject({ count: 1, items: [{ id: log.id }] });` — so both queries are exercised with receipts and the visible log in the same window.
