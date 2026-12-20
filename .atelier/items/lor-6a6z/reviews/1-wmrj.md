---
schema: atelier.review
schema_version: 3
round: 1
commit: af6aa4bd7123b034218be5e457f9d5694ab78926
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Aad06b545-d5a5-40b4-8913-a4cc7294554c
model: null
verdict: changes
created_at: 2026-12-20T03:01:39.347Z
---

## Summary

Reviewed `main...af6aa4bd7123` against mission `lor-kpru`, `.atelier/missions/lor-kpru/decisions.md`, `lor-6a6z` checklist items, `docs/page-archive.md`, and the product sources (`scripts/page-archive.ts`, `src/server/memory/context.ts`, `src/server/graph.ts`, `src/server/memory/pages.ts`, `src/server/device.ts`, `src/server/channel/channel.ts`, `src/server/env.ts`, `runner/{launch.mjs,model.sh,brief.sh,nightly.sh,mail.sh,run-agent.sh,work.sh}`, `src/shared/notebookDrafts.ts`, and Android Quick Capture sources).

Ran all 90 serial tests on the three pre-migrated ordinary-owner socket databases (`wiki_catalog_source_test`, `wiki_catalog_recovery_test`, `wiki_catalog_backup_test` on `/tmp/os-routing.6wpTxXxx/ordinary-pg/socket`) with `LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1` and named URLs per `docs/remaining-wiki-recovery.md`: 11 `remaining-wiki`, 3 `capture-recovery`, 3 `launch-contract`, 6 `connection`, 28 `archive`, and 39 `notebook{Drafts,Files,Git}` tests passed, along with `pnpm typecheck`, `git diff --check`, and verification of all 28 markdown links. Also reproduced two isolation/compatibility failures: static env-file loading before `prepare()` via `src/server/memory/context.js` and failure of the documented two-database `pnpm test:page-archive` command. Did not run HTTP auth, Android UI/builds, real runners, delivery, `test:db`, or live credentials/data (all out of scope).

The core recovery, role-pinning, damaged-subject, wrong-kind, runner-contract, and capture proofs are thorough, accurate, and uphold every adoption limit with no production code changes. Two test-harness isolation defects need fixing before merge.

- **Complexity:** low — focused tests and one companion doc with no production code or new runtime state.
- **Value:** high — mission `lor-kpru` needs this boundary proof and ownership matrix before any ownership expansion.
- **Risk of merging it:** medium — as packaged, it breaks the documented two-database `pnpm test:page-archive` suite and allows an unguarded run to read `~/.config/life-on-rails/env` before `prepare()` refuses.

Value justifies the change once the two harness isolation issues below are fixed.

## Finding 1: Important: `remaining-wiki.test.ts` statically imports `src/server/env.ts` before `prepare()` checks `LOR_ENV_FILE`

Recommendation: fix now

`tests/page-archive/remaining-wiki.test.ts:3-4` statically imports `src/server/memory/context.js` and `src/server/graph.js`, both of which statically import `src/server/env.ts`. At module evaluation time—before `beforeAll` runs `prepare()` and asserts `process.env.LOR_ENV_FILE === "/dev/null"`—`src/server/env.ts:9-17` reads `LOR_ENV_FILE` (defaulting to `~/.config/life-on-rails/env`) via `process.loadEnvFile` into `process.env`. Reproduced with a disposable sentinel file: importing `src/server/memory/context.js` loaded the file's variables immediately at import time.

By contrast, `tests/page-archive/capture-recovery.test.ts:11-15` already avoids this by dynamically importing `src/server/device.js` and `src/db/client.js` inside `beforeAll` *after* `await prepare()`. Defer `context.js` and `graph.js` the same way in `remaining-wiki.test.ts` so an invocation missing `LOR_ENV_FILE=/dev/null` fails in `prepare()` without ever reading LoR's real env file.

## Finding 2: Important: Placing the 3-DB tests under `tests/page-archive/` breaks the documented 2-DB `pnpm test:page-archive` suite

Recommendation: fix now

`package.json`'s `test:page-archive` runs `vitest.page-archive.config.ts`, whose glob `tests/page-archive/**/*.test.ts` now sweeps in `remaining-wiki.test.ts` and `capture-recovery.test.ts`. Both call `prepare()` (`tests/page-archive/remaining-wiki.fixture.ts:68-78`), which requires seven additional environment variables (`LOR_ARCHIVE_BACKUP_URL`, `DATABASE_URL`, `LOR_TEST_DATABASE_URL`, `PGHOST`, `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, `LOR_TEST_SKIP_BOOT=1`). Running the documented two-database command from `docs/page-archive.md:81-82,224-226` (`LOR_ARCHIVE_SOURCE_URL=... LOR_ARCHIVE_TARGET_URL=... pnpm test:page-archive`) fails both new suites in `prepare()` (reproduced: 2 failed suites, 14 skipped tests; and without `LOR_ENV_FILE=/dev/null`, Finding 1 also loads LoR's env file despite `vitest.page-archive.config.ts:3`).

Isolate the 3-DB remaining-wiki tests from the 2-DB `vitest.page-archive.config.ts` glob (for example, place them under a subdirectory with their own Vitest config and narrow `vitest.page-archive.config.ts` to top-level `tests/page-archive/*.test.ts`, keeping `pnpm test` exclusions intact) and update the reproduction command in `docs/remaining-wiki-recovery.md` to match.

## Finding 3: Useful: Server handoff test checks stripped env vars without seeding `LOR_AGENT_TOKEN` into `process.env`

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: The launcher regression now supplies both sentinel secrets before checking their absence. Fixed in cf0cae15 and confirmed by 2-stmk.

In `tests/page-archive/launch-contract.test.ts:90-112`, lines 108-111 assert that `call.options.env` does not contain `DATABASE_URL` or `LOR_AGENT_TOKEN`, but the test does not stub `LOR_AGENT_TOKEN` (or `DATABASE_URL` when run standalone) into `process.env`. Test 2 (`launch-contract.test.ts:86-87`) already verifies `assistantEnvironment` strips both keys directly, so this is not merge-blocking, but stubbing synthetic `DATABASE_URL` and `LOR_AGENT_TOKEN` in Test 3 would make the `t3StartThread`/`t3Handoff` assertions non-vacuous.
