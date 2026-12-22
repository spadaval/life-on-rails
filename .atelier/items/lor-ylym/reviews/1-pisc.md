---
schema: atelier.review
schema_version: 3
round: 1
commit: fbc2cf9b5a40e9c92a702ae3048dfb532ab97224
reviewers:
- thread:delegated-task:command%3Amcp%3Ad0e25243-590f-4c13-b6a7-5e77e52e6125%3Adelegate-task%3Ab8f48f46-0bc1-409b-8cf6-382ba7592b20
model: null
verdict: approve
created_at: 2026-12-22T06:11:52.356Z
---

## Summary

Reviewed `main...fbc2cf9b5a40e9c92a702ae3048dfb532ab97224` across all 16 changed files (`tests/installed-release/*`, `tests/page-backup*`, `docs/*`, and `.atelier/items/lor-ylym/item.md`) against the item brief, `Ready for review` checklist, and reviewer guide.

### Size and judgement

- **Complexity:** medium — adds 333 lines of compiled admission/recovery rehearsal, input digest recording, PG18 backup-fixture schema normalization, and aligned operator/spec docs across 16 files, with no production source or build-input changes.
- **Value:** high — directly proves the mission outcome on the shipped application and scheduled backup command, and fixes a real PG18 fresh-migration cleanup bug in the backup trial fixture.
- **Risk of merging it:** low — zero changes to `src`, `scripts`, `runner`, `cli`, `drizzle`, `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, or `vite.config.ts`; failures in rehearsal or test fixtures are immediately visible and cheap to undo.

The scope fits the outcome without excess; no `Shrink:` or `Reject:` finding applies.

### What was checked and how

1. **Diff, contract, and link audit**
   - Confirmed `fbc2cf9b5a40e9c92a702ae3048dfb532ab97224` leaves all production, operator, CLI, schema, lockfile, and build configuration inputs identical to `8f5953785db9d6b238358b87fd543c3877addce7` and `main` (`24c8db6f7ac33eadeda4c4870c827460c16ed910`).
   - Verified every `Ready for review` requirement and Report claim against `tests/installed-release/trial.sh`, `input-record.mjs`, `exercise.mjs`, `browser.mjs`, `admission.mjs`, and `admission-worker.mjs` (refused reviews, real `SIGKILL` interruptions at `after-reservation` and `after-ref`, pending backup/SQL refusal, exact microsecond and sparse-history preservation, 5-surface browser ownership checks, 24 lost replies across original and admitted runs, 5 cold faults including deleted membership refusing recreation, helper outside checkout, draft/file displacement races, format-2 matched backup, source-denied active restore, second disjoint admission, reversal, and source-denied post-reversal restore).
   - Audited `tests/page-backup/targets.ts`, `tests/page-backup/recovery.trial.ts`, and `tests/page-backup-targets.test.ts` against `drizzle/0005_bizarre_hex.sql`: `requireRecoveryTargets` enforces distinct source/recovery roles before pool creation, and `provisioningSchema` accepts only the exact two PG18 renderings of `entity_birthday_valid` while rejecting any altered bound, operator, column, constraint name, or other schema drift.
   - Verified all relative Markdown links and heading anchors across the 7 updated documentation and item files, confirmed obsolete interim format-3 refusal warnings were removed without weakening safety constraints, and checked the diff for leaked private or absolute host paths (none found).

2. **Isolated source and PG18 database suites (serial)**
   - Inspected and ran the supplied isolated Bubblewrap/PG18 runner (`fresh.sh`) from the checkout against a fresh archived copy with read-only dependencies, network/IPC/PID namespace isolation, and three freshly migrated disposable databases (22 migrations each):
     - TypeScript (`tsc --noEmit`): passed.
     - `vitest.mixed-page-recovery.config.ts`: 1/1 passed.
     - `vitest.page-backup.config.ts`: 87/87 passed.
     - `vitest.page-archive.config.ts` (immediately after backup): 34/34 passed.
     - `vitest.topic-memory.config.ts`: 21/21 passed.
     - `vitest.config.ts --no-file-parallelism`: 477/477 passed.
     - Verified all three databases retained 22 migration journal rows and the isolated cluster shut down cleanly (`result = 0`).

3. **Compiled release rehearsal (serial)**
   - Verified the supplied off-host build archive SHA-256 (`43e90be27d2bd5a8285a8b1490c1fcbba409c7a9e298bed41e62a5085fc27672`) before and after execution.
   - Extracted `git archive fbc2cf9b5a40e9c92a702ae3048dfb532ab97224` and the verified `dist.tgz` into a fresh mode-0700 temporary directory with private short-path `HOME` and `TMPDIR` and symlinked `node_modules`, and ran `bash tests/installed-release/trial.sh` under `env -i` with Node 22.20.0, PostgreSQL 18.7, and Chrome 155.0.8059.39.
   - All 25 phases passed cleanly (`evidence/status.json` written; cluster stopped cleanly).
   - Reproduced every recorded digest and key count in `evidence/inputs.json` and `evidence/status.json`:
     - 310 source files: `e4a23a204f5b0e9f2e014228f1d7ccbf3d501a74e2a6e40d3e7acad9b8f46aa6`
     - 6 rehearsal files: `34fbfc170721d97fb204ce889bd0350c71ddd5a6c26a40c8fa3882ce9edf066f`
     - 74 compiled files: `f6e78a9cd3a6fcec91f764bba3828af3ef60cd99f7ec5a2c5ff99eba1f1c0c93`
     - `admissionReview`: 11 refusals, killed at `after-reservation` and `after-ref`, sparse history, enrollment, and roles preserved, pending backup refused.
     - `admittedCold`: 5 cold faults, missing membership cannot recreate.
     - `admittedRecovery`: 38 tables, 16 pages, 49 versions, source unavailable, active.
     - `admittedReversedRecovery`: 38 tables, 16 pages, 51 versions, source unavailable, inactive.

### What was not checked

- Did not rebuild `dist` locally or re-run the five earlier source-only suites (`installed-topic-writer`, `installed-page-serving`, `topic-writer`, `dated-writer`, `mixed-page-writer`), as production inputs were unchanged and the assigned review checks targeted the compiled release rehearsal plus `fresh.sh` (`typecheck`, `mixed-recovery`, `backup`, `archive`, `memory`, `pure`).
- Live timers, OS permissions beyond isolated fixtures, external network, and live cutover remain outside the synthetic rehearsal as documented.

No findings. Ready to approve.
