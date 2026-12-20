---
schema: atelier.review
schema_version: 3
round: 2
commit: 39f5c619acfb318b44f466484922abd5ae3aff1b
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A1b7bd116-1bf6-40f5-9faf-70b03755a6a3
model: null
verdict: approve
created_at: 2026-12-20T03:12:50.087Z
---

## Summary

Reviewed round-2 changes (`af6aa4bd7123..39f5c619acfb`, plus full `main...39f5c619acfb` file set) against `lor-6a6z`, `.atelier/missions/lor-kpru/decisions.md`, `1-wmrj.md`, `docs/remaining-wiki-recovery.md`, `vitest.remaining-wiki.config.ts`, `vitest.page-archive.config.ts`, `vitest.config.ts`, and `tests/remaining-wiki/*`.

Verified serially on the three pre-migrated ordinary-owner socket databases (`wiki_catalog_source_test`, `wiki_catalog_recovery_test`, `wiki_catalog_backup_test` on `/tmp/os-routing.6wpTxXxx/ordinary-pg/socket`) with `LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1`:
- Three-DB suite (`vitest.remaining-wiki.config.ts`): 17/17 passed (11 `remaining-wiki`, 3 `capture-recovery`, 3 `launch-contract`).
- Two-DB suite (`pnpm test:page-archive` with `LOR_ARCHIVE_BACKUP_URL`, `DATABASE_URL`, and `LOR_TEST_DATABASE_URL` unset): 34/34 passed (28 `archive`, 6 `connection`).
- Pure notebook suite (`notebookDrafts`, `notebookFiles`, `notebookGit`): 39/39 passed.
- `pnpm typecheck`, `git diff --check`, and all 28 markdown links (`docs/remaining-wiki-recovery.md` and `item.md`) passed; `vitest list` confirmed `.trial.ts` files are excluded from both default `pnpm test` and `pnpm test:page-archive`.
- Sentinel env-file check with a `process.loadEnvFile` hook: both DB trials refused in `prepare()` with zero `process.loadEnvFile` calls, and `launch-contract.trial.ts` only passed `/dev/null` (and now stubs synthetic `DATABASE_URL`/`LOR_AGENT_TOKEN` to make its stripping assertions non-vacuous).

Did not run `test:db`, builds, services, HTTP auth, Android UI, real runners, delivery, or live credentials/data (out of scope). Both round-1 findings are cleanly resolved with no production code changes and no new issues.

## Finding 1: Important: `remaining-wiki.test.ts` statically imports `src/server/env.ts` before `prepare()` checks `LOR_ENV_FILE`
Recommendation: fix now
Was: 1-wmrj.1
Response: fixed in cf0cae15ae7d21f4d2fd1fbb81e37b2f0bdc0875
Now: fixed

Deferred `src/server/clock.js`, `src/server/memory/context.js`, and `src/server/graph.js` to dynamic imports inside `contexts()` after `prepare()`. Verified with a sentinel `LOR_ENV_FILE` and `process.loadEnvFile` hook that both DB suites fail in `prepare()` without calling `process.loadEnvFile`.

## Finding 2: Important: Placing the 3-DB tests under `tests/page-archive/` breaks the documented 2-DB `pnpm test:page-archive` suite
Recommendation: fix now
Was: 1-wmrj.2
Response: fixed in cf0cae15ae7d21f4d2fd1fbb81e37b2f0bdc0875
Now: fixed

Isolated the 3-DB suite under `tests/remaining-wiki/*.trial.ts` with `vitest.remaining-wiki.config.ts` and updated `docs/remaining-wiki-recovery.md`. Verified `pnpm test:page-archive` passes 34/34 with only two DB URLs set and default `pnpm test` excludes `.trial.ts`.
