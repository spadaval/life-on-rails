---
schema: atelier.review
schema_version: 3
round: 1
commit: 2720eab4b6b7dce7b685e5b3549aed0dce2d27c0
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A1b162a8e-3e54-40c7-bedf-32b61600df1c
model: null
verdict: approve
created_at: 2026-12-20T00:50:27.140Z
---

## Summary

Reviewed the full `main...2720eab4b6b7dce7b685e5b3549aed0dce2d27c0` diff (`scripts/page-archive.ts`, `tests/page-connection.test.ts`, `tests/page-archive/connection.test.ts`, `docs/page-archive.md`, `docs/lor-journal.md`), `postgres` 3.4.9 option-parsing behavior against ambient `PG*` variables, and all callers of `checkConnection` (`scripts/page-archive.ts`, `scripts/dated-backup.ts`, `scripts/backup-postgres.{ts,mjs}`, `scripts/lor-journal.{ts,mjs}`, `scripts/page-writer-core.ts`, `scripts/dated-pages.ts`, `scripts/topic-clients.ts`, `src/server/memory/datedServing.ts`, and `src/db/client.ts`).

Verified the ordinary PostgreSQL 18.7 peer role (`rolsuper`, `rolcreaterole`, `rolcreatedb`, `rolreplication`, `rolbypassrls`, `pg_monitor`, `pg_read_all_settings` all false; `pg_settings` omits `unix_socket_directories`) and ran serially against only the assigned isolated fixture databases (with migrations only on `archive_source_test`/`archive_target_test`):
- `pnpm typecheck`, `atelier check`, `git diff --check` (all passed)
- `pnpm test` (48 files, 439 tests passed, including 14 pure `tests/page-connection.test.ts` cases)
- `pnpm test:page-archive` (2 files, 34 tests passed, including 6 real-socket `tests/page-archive/connection.test.ts` cases covering repeatable-read read-only checks, commit/rollback lock cleanup, live missing-signal refusal, wrong database, directory symlink with hostile ambient libpq vars, and socket-file symlink/regular-file refusal)
- `pnpm test:dated-writer` (6 files, 103 tests passed, covering enrollment, serving preflight, journal helper, SQL-only and dated backups, restore/rebuild, and reversal)

Could not exercise a live privileged role with visible `unix_socket_directories` under the unprivileged-role-only constraint; that branch was verified by code inspection and the pure tests in `tests/page-connection.test.ts`. Production build and combined adoption rehearsals remain central checks outside this review.

## Size

- **Complexity:** low — localized to `checkConnection` in `scripts/page-archive.ts` plus focused tests and runbook docs, with no schema, API, or caller contract changes.
- **Value:** high — unblocks inspecting, activating, serving, backing up, and restoring journals under an ordinary PostgreSQL 18 database owner without monitoring or elevated rights.
- **Risk of merging it:** low — preserves the visible-setting check, fails closed on socket-file links, mismatched cluster/database/port/TCP, lock contention, and unexpected errors, and releases peer connections and transaction-scoped advisory locks cleanly on commit, rollback, or error.

## Findings

No findings. All `Ready for review` criteria and scope boundaries hold, callers handle read-only transactions, cleanup, restore, and private diagnostics properly, and the documented limits are accurate.
