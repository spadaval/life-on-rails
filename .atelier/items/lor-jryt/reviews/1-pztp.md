---
schema: atelier.review
schema_version: 3
round: 1
commit: e20c5ceddf8272e6489104de81e720c384e0d6ae
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A676e3f60-8934-4a92-9a17-fa854fde9ae5
model: null
verdict: changes
created_at: 2026-12-20T03:02:52.424Z
---

## Summary

Reviewed the full diff `main...e20c5ceddf8272e6489104de81e720c384e0d6ae` (11 files: `scripts/page-writer-core.ts`, `scripts/mixed-page-trial.ts`, `src/server/memory/client.ts`, `docs/mixed-page-writer.md`, `tests/mixed-page-writer/{fixture,worker,writer.test}.ts`, `package.json`, `vitest.config.ts`, `vitest.mixed-page-writer.config.ts`, `.atelier/items/lor-jryt/item.md`) against the `lor-kpru` mission charter, `decisions.md`, and existing readers/writers (`src/server/memory/{pages,notes,datedServing}.ts`, `src/server/api/v1.ts`, `src/server/review.ts`, `scripts/{topic-writer,dated-writer,dated-backup,topic-clients}.ts`).

Verified serially against the pre-migrated disposable PostgreSQL socket (`/tmp/os-routing.6wpTxXxx/ordinary-pg/socket`: `wiki_coord_source_test`, `wiki_coord_recovery_test`, `wiki_coord_backup_test`) with `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, `LOR_TEST_SKIP_BOOT=1`, and explicit URLs:
- `pnpm test:mixed-page-writer`: 25/25 passed
- `pnpm test:topic-writer`: 27/27 passed
- `pnpm test:dated-writer`: 103/103 passed
- `pnpm test:page-archive`: 34/34 passed
- `pnpm test:topic-memory`: 21/21 passed
- `pnpm typecheck` and `git diff --check main...e20c5ceddf82`: passed
- Independent disposable-DB reproduction of stale/torn-down and closed-handle cases via `node --import tsx -e` (cleaned afterward).

Confirmed real single-transaction atomic reconciliation across both pending Git edits, advisory locks `(190027, 1)` then `(190027, 2)` acquired before any table/row lock, immediate per-writer `set_config(..., '', true)` clearing, 4-trigger + function guard verification (`tgtype` 31/34, `tgenabled = 'O'`, `prosrc` match), exact slug forwarding vs mixed prefix listings, duplicate-topic `page-exists` / first-date / new-topic-SQL create routing, and zero production-boot or standalone-writer regressions.

### Size

- **Complexity:** medium — extends the shared publisher with a disposable mixed-read coordinator (`mixedTrial`), adds `installMixedPageTrial` and slug forwarding in `client.ts`, and adds focused integration tests.
- **Value:** high — core prerequisite for `lor-kpru` and `lor-u1zs` so mixed readers see both Git histories atomically without breaking single-group isolation.
- **Risk of merging it:** low-to-medium — strictly opt-in disposable trial with no production boot changes, but `readScoped` currently leaks raw `PostgresError` (`42P01`) on missing/torn-down schemas before guard checks, breaking the `Refused` contract that mixed readers and Notes fallback rely on.

Value justifies the change once Finding 1 is fixed.

## Finding 1: Important: `readScoped` queries `member` tables before checking guards, leaking raw `PostgresError` (`42P01`) instead of `Refused` on torn-down or missing schemas

Recommendation: fix now

In `scripts/page-writer-core.ts:365-368`, `readScoped` executes `topic.group(tx)` and `dated.group(tx)` before `guards(tx)` / `reconcile(tx)` (and without `.catch(unavailable)`):

```ts
if (groups.topics && groups.dated) {
  const topics = await topic.group(tx), dates = await dated.group(tx);
  requireThat(!topics.some(p => dates.some(q => p.id === q.id || p.slug === q.slug)), "publisher membership overlaps");
}
```

Reproduced on `wiki_coord_source_test`: after `await f.topic.reverse(); await f.topic.teardown()` (which runs `DROP SCHEMA lor_topic_trial CASCADE`), or when calling `installMixedPageTrial` on a database missing either enrollment schema:
- Single-slug `readPage(db, topicSlug)` skips lines 365-368, runs `topic.reconcile(tx)` -> `control(tx)` -> `guards(tx)`, and properly throws `Refused("topic-writer-unavailable", "topic guards are missing or altered")`.
- Mixed `listPages(db)`, `getNotes(db, {})`, and `installMixedPageTrial` hit `SELECT id, slug FROM lor_topic_trial.member` first and throw raw `PostgresError` (`42P01`: `relation "lor_topic_trial.member" does not exist`).

This violates the error-boundary contract in `scripts/page-writer-core.ts:55` ("Keep storage diagnostics out of the API"), breaks stale-writer refusal after full reversal/teardown (Done when 1 & 3), and breaks `notes.ts:15` / `decisions.md:81-90` ("Do not guess scope on unknown errors"), where Notes and API handlers distinguish `Refused` (409 / degraded fallback) from unknown errors (500). Similarly, line 362 `await checkConnection(tx, target)` omits `.catch(unavailable)` and throws `ArchiveRefusal` rather than `Refused("topic-writer-unavailable")`.

Check selected `guards(tx)` (via `.catch(unavailable)`) before querying `topic.group(tx)` / `dated.group(tx)` (and wrap `checkConnection(tx, target)` and `group(tx)` with `.catch(unavailable)`), preserving the overlap check prior to reconciliation. Add a test verifying `Refused("topic-writer-unavailable")` after `topic.teardown()` (missing schema) and when calling `installMixedPageTrial` without an enrolled schema.

## Finding 2: Useful: `writer.update` and `writer.create` do not guard against a closed coordinator handle

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: Closed trial handles now refuse both update and create in f6992148. Review 2-57j5 confirmed the fix.

In `scripts/mixed-page-trial.ts:26-35`, `readScoped` enforces `requireThat(!closed, "mixed trial is closed")`, but `update` and `create` delegate directly to `core.topic`/`core.dated` (or return `page-exists` for `topics.has(input.slug)`) without checking `closed`. Reproduced on `wiki_coord_source_test`: after `await trial.close()`, `trial.writer.update(...)` throws a raw `CONNECTION_ENDED` error containing the local socket path, and `trial.writer.create({ slug: topicSlug, ... })` returns `Refused("page-exists")` instead of `Refused("topic-writer-unavailable", "mixed trial is closed")`. Because `trial.close()` detaches from `db`, pool-routed callers are unaffected, so this only affects retained `trial.writer` references; gating `update`/`create` on the same `closed` check makes the handle contract uniform.
