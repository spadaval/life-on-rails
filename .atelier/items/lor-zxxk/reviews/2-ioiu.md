---
schema: atelier.review
schema_version: 3
round: 2
commit: c751c039300d53f1101de667f70de88f578ac349
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A129549e4-4fd7-40bb-9858-c5acb2e19fb4
model: null
verdict: approve
created_at: 2026-12-20T05:50:31.758Z
---

## Summary

Verified round 2 (`main...c751c039300d53f1101de667f70de88f578ac349`, round-2 fix commit `f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6`) against the `lor-zxxk` goal, Ready-for-review criteria, and mission `lor-pki9` decisions. All 8 fix-now findings from round 1 are fixed and backed by targeted regression tests; the deferred round-1 Useful items (nested file edit/session/import recovery and coordinator/capture error normalization) were also addressed. No new defects were found.

### What was checked and how

- Audited the round-2 diff (`96c2a34e...c751c039`) and full branch diff (`main...c751c039`) across `scripts/page-writer-core.ts`, `scripts/dated-files.ts`, `scripts/installed-topic-writer.ts`, `scripts/topic-contract.ts`, `scripts/topic-pages.ts`, `scripts/backup-postgres.ts`, `scripts/dated-backup.ts`, `src/server/memory/client.ts`, `src/server/memory/notes.ts`, `src/server/memory/pageAmendment.ts`, `src/server/memory/pages.ts`, `docs/installed-topic-writer.md`, and the test/fixture files.
- Verified `atelier check`, `git diff --check main...c751c039300d53f1101de667f70de88f578ac349`, and `tsc --noEmit` (all passed).
- Ran all 8 isolated synthetic test suites serially on the disposable local Unix-socket PostgreSQL instance (`wiki_catalog_source_test`, `wiki_catalog_recovery_test`, `wiki_catalog_backup_test`, `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, `LOR_TEST_SKIP_BOOT=1`, temporary `HOME`, local Node 22 + local Vitest entrypoint, no live config/data, no builds or network):
  - `vitest.installed-topic-writer.config.ts`: 46/46 passed (1 file)
  - `vitest.config.ts`: 443/443 passed (49 files)
  - `vitest.topic-writer.config.ts`: 27/27 passed (2 files)
  - `vitest.dated-writer.config.ts`: 103/103 passed (6 files)
  - `vitest.mixed-page-writer.config.ts`: 37/37 passed (3 files)
  - `vitest.mixed-page-recovery.config.ts`: 1/1 passed (1 file)
  - `vitest.page-archive.config.ts`: 34/34 passed (2 files)
  - `vitest.topic-memory.config.ts`: 21/21 passed (1 file)
  - Total: 712/712 passed across 65 test files.
- Production build and combined multi-owner serving/backup exercises remain out of scope for this item as documented.

## Finding 1: Critical: `adoptionJournal` mutates a pending journal during `inspect`, `activate`, and `rebuild`
Recommendation: fix now
Was: 1-3cp9.1
Response: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
Now: fixed

`adoptionJournal(tx)` in `scripts/page-writer-core.ts` now verifies the journal strictly read-only (`control`, `marker`, `ref`, settled `projected === head` and single-head marker, `checkedProjection`, `files(..., false)`, `verifyRef`) without calling `journal.reconcile`. Verified by tests in `tests/installed-topic-writer/writer.test.ts` covering `inspect` and `activate` against journal saves interrupted at `after-journal` and `after-ref` with a local draft on disk; `rebuild` uses the same path.

## Finding 2: Critical: Guard verification omits `pg_trigger.tgattr`, allowing column-filtered `UPDATE OF` triggers to bypass protection
Recommendation: fix now
Was: 1-3cp9.2
Response: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
Now: fixed

`guardsEnabled()` in `scripts/page-writer-core.ts` now requires `t.tgqual IS NULL AND cardinality(t.tgattr) = 0`, and `tests/installed-topic-writer/writer.test.ts` verifies that an `UPDATE OF title` trigger is refused, repaired by `restoreGuards`, and blocks subsequent body updates.

## Finding 3: Critical: `chain()` does not verify historical version retention across commits
Recommendation: fix now
Was: 1-3cp9.3
Response: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
Now: fixed

`chain()` now calls `verifyTopicHistory(before.snapshot, after.snapshot)` on every topic history step, checking head-version progression and retained-version immutability while sharing `canAmendPage` (`src/server/memory/pageAmendment.ts`) and a single `writtenAt` timestamp with `updatePageInTransaction` (`src/server/memory/pages.ts`). Covered by both a negative test dropping an imported historical version while keeping its receipt and a positive UI-amendment test.

## Finding 4: Important: `group()` uses database-collation `ORDER BY slug`, diverging from JS code-unit sort on non-C locales
Recommendation: fix now
Was: 1-3cp9.4
Response: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
Now: fixed

`group()` in `scripts/page-writer-core.ts` now orders by `slug COLLATE "C"` for both member and dated-page queries, matching `validateSnapshot`'s code-unit sort. Verified with a test applying ICU `da-DK-x-icu` collation (where `aa` sorts after `ab`) to `lor_topic_writer.member.slug`.

## Finding 5: Important: `inspectForCapture()` requires active triggers unconditionally, breaking `filesStatus` and matched capture after inactive `removeGuards()`
Recommendation: fix now
Was: 1-3cp9.5
Response: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
Now: fixed

`guards(tx, observing)` skips trigger verification only when `observing && this.opts.topic && c.active === false` after checking trial absence, format, marker, prefix, and database identity; `inspectForCapture(tx)` verifies inactive marker/ref without calling `resumePublication`. Verified by tests running `filesStatus`, `open`, and `reviewFile` after `reverse()` + `removeGuards()`.

## Finding 6: Important: `rebuild` / `rebind` accepts missing nested topic directories/files and retains stale source directory inodes
Recommendation: fix now
Was: 1-3cp9.6
Response: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
Now: fixed

`rebind()` in `scripts/dated-files.ts` now refuses any missing enrolled directory or working file and replaces `state.directories` with only the newly verified relocated directory identities. Verified by `rebuild` tests removing both the nested directory (`Wiki/topics/maps`) and nested file (`Wiki/topics/maps/harbor.md`).

## Finding 7: Important: Scheduled backup refusal test omits valid dated settings and a positive control, so it does not prove the topic gate
Recommendation: fix now
Was: 1-3cp9.7
Response: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
Now: fixed

The scheduled backup test in `tests/installed-topic-writer/writer.test.ts` now passes valid `LOR_DATED_MODE=git`, `LOR_DATED_PREFIX`, and `LOR_DATED_REPOSITORY`, establishes a passing dated-set backup positive control alongside eight `lor-20260101T00000*.dump` files, and then proves refusal without new files or rotation for active `lor_topic_writer`, inactive `lor_topic_writer`, and `lor_topic_trial`.

## Finding 8: Important: `InstalledTopicWriter.reviewFile` returns stale pre-crash bytes while file installation is pending
Recommendation: fix now
Was: 1-3cp9.8
Response: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
Now: fixed

`InstalledTopicWriter.reviewFile` in `scripts/installed-topic-writer.ts` now checks `verified.enrolling`, `verified.projected !== verified.revision`, `!status.state`, `status.state.pending`, `status.state.revision !== verified.revision`, and `status.revision !== verified.revision` (backed by `projected` returned from `inspectForCapture`/`observe`). Verified by tests interrupting updates at `after-ref` and `after-files` before reconciling.
