---
schema: atelier.review
schema_version: 3
round: 2
commit: 9ced3e05e3a937a8fa8fbd9647bbeac5a9da0c8c
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Aefb77f05-594c-4ec8-b4c2-3cf4a92c3969
model: null
verdict: approve
created_at: 2026-12-20T14:21:49.482Z
---

## Summary

Reviewed `main...9ced3e05e3a937a8fa8fbd9647bbeac5a9da0c8c` on branch `lor-quzl` against `.atelier/items/lor-quzl/item.md`, `.atelier/missions/lor-ovu6/decisions.md`, and round 1 review `.atelier/items/lor-quzl/reviews/1-tm55.md`.

What was checked and how:
- Audited all 24 changed files across `scripts/`, `src/`, `docs/`, `tests/`, and `vitest*.ts`, plus unchanged callers (`src/server/api/v1.ts`, `src/server/noteCapture.ts`, `scripts/dated-files.ts`, `scripts/topic-contract.ts`).
- Verified round 1 fixes (`27ccccb0`) and subsequent round 2 hardening (`4081185f` through `8f1e7495`), including lock-release ordering on writer retirement, in-place authored exclusion enforcement (`requireAuthoredProtection`), `rememberTopics()`/`owns` legacy alignment, read-only pending-admission verification (`checkPendingForServing`), independent ref/marker claim collection (`PageWriter.topicRefClaims`, `claimRepository`, `checkExcludedId`), registration-change refusal during discovery/shutdown, immediate Notes refusal refresh (`RefreshRefusal`), History head redirect keeping the live editor mounted across competing saves, and Vite watch/HMR disabling in `tests/installed-page-serving/admission.playwright.ts`.
- Ran all checks serially against the three assigned disposable PostgreSQL 18 Unix socket databases (`PGHOST`, `DATABASE_URL`, `LOR_TEST_DATABASE_URL`, `LOR_TOPIC_*_URL`, `LOR_DATED_*_URL`, `LOR_ARCHIVE_*_URL`, `LOR_BACKUP_TARGET_URL`, `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, `LOR_TEST_SKIP_BOOT=1`, fresh private disk-backed `HOME` and `TMPDIR`, local Node/PostgreSQL `PATH`):
  - `git diff --check main...9ced3e05e3a937a8fa8fbd9647bbeac5a9da0c8c`: passed.
  - `node node_modules/typescript/bin/tsc --noEmit`: passed.
  - `vitest.config.ts --maxWorkers=1 --no-file-parallelism`: 54 files, 475 passed.
  - `vitest.installed-page-serving.config.ts`: 3 files, 90 passed.
  - `vitest.installed-topic-writer.config.ts`: 6 files, 158 passed, immediately followed by `vitest.page-archive.config.ts`: 2 files, 34 passed.
  - `vitest.mixed-page-writer.config.ts`: 3 files, 37 passed.
  - `vitest.topic-writer.config.ts`: 2 files, 27 passed.
  - `vitest.dated-writer.config.ts`: 6 files, 110 passed.
  - `vitest.topic-memory.config.ts`: 1 file, 21 passed.
  - `vitest.page-backup.config.ts`: 3 files, 87 passed, immediately followed by `vitest.page-archive.config.ts`: 2 files, 34 passed.
  - `LOR_NOTE_NODE_BIN=... bash tests/note-capture/run.sh all`: passed (typecheck plus 47, 11, 3, and 49 checks).
  - Real loopback Playwright checks (off-origin requests blocked):
    - `node --import tsx tests/installed-page-serving/admission.playwright.ts`: passed (`writes: 2`, `writeMilliseconds: [138, 8688]`, `publishedVersions: 1`, `receipts: 1`).
    - `LOR_ADMISSION_HISTORY=1 node --import tsx tests/installed-page-serving/admission.playwright.ts`: passed (`writes: 2`, `writeMilliseconds: [199, 10538]`, `publishedVersions: 1`, `receipts: 1`).
    - `LOR_ADMISSION_HISTORY=conflict node --import tsx tests/installed-page-serving/admission.playwright.ts`: passed (`writes: 2`, `writeMilliseconds: [169, 6252]`, `publishedVersions: 2`, `receipts: 2`, `clashResolved: true`).
    - `node --import tsx tests/page-guard/notes.playwright.ts`: passed all four `lor_topic_writer`/`lor_dated_writer` x `control`/`member` structural guard damage cases.
- Ran five independent synthetic probes against the disposable source database:
  1. Warmed format-2 handle upgraded to format 3 with `/<prefix>/authored/` removed from `.git/info/exclude`: direct `writer.update` refused as required (`literal anchored topic exclusions required in .git/info/exclude`).
  2. Format-2 installation with `lor_topic_writer.control` dropped and a cold `readPage` on an enrolled topic first: `pageWriter` stayed conservatively broad until a non-member read ran `checkDiskInventory`, after which `readPage` succeeded and `pageWriter` cleared for the SQL sibling.
  3. Active format-3 installation stopped `after-journal` on an ordinary edit, read via an unselected SQL sibling on a coordinator with unset topic settings (`LOR_TOPIC_MODE=""`): sibling read succeeded, and `checkDiskInventory` settled the prepared ordinary ref/marker (recorded as Finding 3 below).
  4. Cancelled first admission (format 3, no admitted members) under a marker outage: cancelled page remained readable, editable, and digest-toggleable in SQL while enrolled topics were withheld.
  5. Reversed format-3 installation with topic settings unset and vault removed: SQL updates and Notes reads succeeded with `destination: null`.

What was not checked:
- Production build, deployment, and the integrated release exercise (explicitly owned by `lor-ylym`).

## Finding 1: Important: Closing a superseded writer handle under the topic advisory lock deadlocks competing saves across format 2 to 3
Recommendation: fix now
Was: 1-tm55.1
Response: fixed in 27ccccb064713b8a14c017703c0eacddf2fc4c40
Now: fixed

Verified in `src/server/memory/pageServing.ts` (`readScoped`/`retire`/`close`), `scripts/dated-files.ts` (`requireAuthoredProtection`), and `scripts/page-writer-core.ts` (`topicEvidence`): superseded handles now drain only after the `db.begin(...)` transaction settles and releases its advisory locks (and `close()` awaits `retiring`), and a queued update on a warmed format-2 handle upgrades its adapter to require `/<prefix>/authored/` protection under the mutation lock. Covered by new regression tests in `tests/installed-page-serving/admission.test.ts` and confirmed by an independent probe removing the authored exclusion before a direct update on a warmed format-2 handle.

## Finding 2: Important: Synchronous `owns` (`pageWriter`) contradicts `select`/`readScoped` on cold and damaged format 2 installations
Recommendation: fix now
Was: 1-tm55.2
Response: fixed in 27ccccb064713b8a14c017703c0eacddf2fc4c40
Now: fixed

Verified in `src/server/memory/pageServing.ts` (`rememberTopics`/`owns`) and `tests/installed-page-serving/admission.test.ts`: `rememberTopics()` now preserves `originalOnly = found.legacy` and keeps `topicNamespace = true` on unverified cold format 2 until the signature is confirmed, gating `owns` on `originalOnly ? slug.startsWith("topics/") : possibleTopicMember(slug)`. Round 1's two non-blocking deferrals (disk marker verification during settings outages and nested-note `fileCommand` in `pageSaveProblem`) were also addressed cleanly.

## Finding 3: Useful: Disk inventory cross-check during a settings outage can settle a prepared ordinary publication
Recommendation: defer
Taken: lor-luwt by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2

In `src/server/memory/pageServing.ts`, `checkDiskInventory()` verifies a present marker during a settings outage (`c.active && found.invalid`) by opening a temporary `PageWriter.connectForCoordinator` and calling `inspectForCapture(probe)`. Inside `scripts/page-writer-core.ts`, `inspectForCapture()` calls `resumePublication()` whenever `c.active` is true.

Reproduced on the disposable source database: after an active format-3 installation stops at `after-journal` during an ordinary edit (leaving two heads in `lor-topic-writer.json` and the private ref at the parent), reading an unselected SQL sibling (`projects/neighbor`) through a coordinator with `LOR_TOPIC_MODE`, `LOR_TOPIC_REPOSITORY`, and `LOR_TOPIC_PREFIX` all unset succeeds while advancing `refs/lor/topic-pages` and settling `lor-topic-writer.json` from 2 heads to 1.

This is safe to merge as-is: `resumePublication()` runs under the topic advisory lock, validates the local database identity, Git identity, full chain, `checkAdmissionHistory`, and working-file parent state, and never touches pending or unrecorded admissions (`checkPendingForServing` is used when `found.pending`, and `checkAdmissionHistory` refuses any unrecorded admission). Still, a process with unset or mismatched `LOR_TOPIC_*` settings would ideally keep its disk cross-check strictly read-only rather than mutating `.git` pointers during an unrelated SQL sibling read.
