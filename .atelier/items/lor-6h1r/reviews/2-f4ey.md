---
schema: atelier.review
schema_version: 3
round: 2
commit: a84d8f004dd5194b3b05674d22476bd0515ed54f
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A9055990d-d156-49a4-8e74-bfb40e3d85eb
model: null
verdict: approve
created_at: 2026-12-20T06:35:45.540Z
---

## Summary

Independently reviewed `lor-6h1r` round 2 at `a84d8f004dd5194b3b05674d22476bd0515ed54f` (`main...a84d8f004dd5194b3b05674d22476bd0515ed54f` and round-1-to-round-2 delta `ea44dd9b62e4...a84d8f004dd5`) against `AGENTS.md`, `lor-pki9` decisions, `lor-6h1r` acceptance criteria/scope, and the round 1 findings.

Audited all changed files (`scripts/installed-topic-writer.ts`, `scripts/lor-topic.mjs`, `scripts/lor-topic.ts`, `docs/lor-topic.md`, `docs/installed-topic-writer.md`, `tests/installed-topic-writer/helper.test.ts`, `vitest.topic-helper.config.ts`) and cross-checked them against `scripts/page-writer-core.ts`, `scripts/dated-files.ts`, `scripts/dated-contract.ts`, `scripts/topic-contract.ts`, `scripts/topic-pages.ts`, `scripts/lor-journal.mjs`, `scripts/lor-journal.ts`, and `src/shared/diff.ts`. Confirmed scope isolation (application settings/UI, journal launcher/helper, shared publisher, scheduled backup, and `package.json` remain untouched), executable mode on `scripts/lor-topic.mjs` (`100755`), locked observation via `PageWriter.observe` computing `settled` across Git, SQL projection, file state, pending state, and `state.synced` digests, refusal of missing/invalid-UTF-8 `review` while SQL projection lags, and strict `LOR_ENV_FILE` handling when explicitly set.

Verification commands run serially against the synthetic PG18 Unix socket (`PGHOST=/tmp/os-routing.6wpTxXxx/helper-pg/socket`, databases `wiki_catalog_source_test`/`wiki_catalog_recovery_test`/`wiki_catalog_backup_test`, private temporary `HOME`, `LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1`, scoped Node 22/PG18 `PATH`):
- `git diff --check main...a84d8f004dd5194b3b05674d22476bd0515ed54f` (pass)
- `node --check scripts/lor-topic.mjs` (pass)
- `node node_modules/typescript/bin/tsc --noEmit` (pass)
- `node node_modules/vitest/vitest.mjs run --config vitest.topic-helper.config.ts` (1 file, 16/16 pass)
- `node node_modules/vitest/vitest.mjs run --config vitest.installed-topic-writer.config.ts` (2 files, 62/62 pass: 46 installed writer + 16 helper)
- `node node_modules/vitest/vitest.mjs run --config vitest.dated-writer.config.ts tests/dated-writer/journal.test.ts` (1 file, 11/11 pass)
- `node node_modules/vitest/vitest.mjs run` (49 files, 443/443 pass)
- `atelier check` (pass, normal `PATH`)
- Independent edge-case probes against the synthetic fixture (all 5 pass): explicit `LOR_ENV_FILE=""` and directory path refuse even with all four env settings present; `LOR_ENV_FILE=/dev/null` succeeds with all four env settings; mismatched `state.synced` digest refuses as pending; interrupted `beginSession` at `after-projection` (body/version unchanged, SQL behind Git) refuses `status` and `review` as pending.

Limits: no production build, live database, real operator config/vault, host symlink installation, or browser/UI rehearsal (`lor-b29s`) was run.

## Finding 1: Important: Pending SQL projections pass status and skip pending-publication checks
Recommendation: fix now
Was: 1-13wo.1
Response: fixed in f65e620f1d86da2038f86d93b7d9ac2abd3ca493
Now: fixed

Verified in `scripts/installed-topic-writer.ts` (`filesStatus` computes `settled` inside `PageWriter.observe` under the publisher lock across `active`, `!enrolling`, `projected === revision`, `status.revision === revision`, `state?.revision === revision`, `!state.pending`, and every `state.synced[slug] === fileDigest(published)`, and `reviewFile` reuses `filesStatus`), `scripts/lor-topic.ts` (`need(status.settled, ...)` runs before all commands including missing/invalid-UTF-8 `review`), `scripts/lor-topic.mjs` (explicit `LOR_ENV_FILE` no longer ignores `ENOENT`), `docs/lor-topic.md`, and `tests/installed-topic-writer/helper.test.ts` (covering all four boundaries plus missing/invalid-UTF-8 `review` and missing explicit `LOR_ENV_FILE`), plus independent probes for session-only `after-projection` lag, `state.synced` mismatch, and explicit empty/directory/`/dev/null` `LOR_ENV_FILE`.
