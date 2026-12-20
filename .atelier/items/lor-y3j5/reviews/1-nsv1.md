---
schema: atelier.review
schema_version: 3
round: 1
commit: 2684b795ebb7788ea021a6c0f6dc5090617f8fe6
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A40d8562d-6249-4ce0-8a3c-4613cb2f1df4
model: null
verdict: approve
created_at: 2026-12-20T11:33:52.582Z
---

## Summary

Reviewed the full diff `main...2684b795ebb7788ea021a6c0f6dc5090617f8fe6` across `scripts/lor-topic.ts`, `scripts/lor-topic.mjs`, `docs/lor-topic.md`, `tests/installed-topic-writer/helper-admission.test.ts`, `tests/installed-topic-writer/admission.test.ts`, `vitest.topic-helper.config.ts`, and `.atelier/items/lor-y3j5/item.md` against the `lor-ovu6` decisions and `lor-y3j5` brief, along with the shared admission and publisher contracts in `scripts/topic-admission.ts`, `scripts/installed-topic-writer.ts`, `scripts/page-writer-core.ts`, `scripts/dated-files.ts`, `scripts/topic-contract.ts`, and `scripts/topic-pages.ts`.

- **Complexity:** low — small, direct replacement of the interim helper gate using existing shared admission, path, and observation primitives, plus dedicated tests and runbook updates.
- **Value:** high — completes the author review/import/session workflow for operator-admitted notes required by `lor-ovu6` without disturbing original topics or unenrolled SQL neighbors.
- **Risk of merging it:** low — refuses pending admissions before observation under the topic advisory lock, preserves strict target/digest/installation/membership binding, keeps app and backup interim gates intact, and leaves all existing helper and journal regressions green.

### Verification

Executed serially on the isolated synthetic PG18 cluster (`PGHOST`, `DATABASE_URL`, `LOR_TEST_DATABASE_URL`, `LOR_TOPIC_SOURCE_URL`, `LOR_DATED_SOURCE_URL`, `LOR_ARCHIVE_SOURCE_URL`, `LOR_TOPIC_TARGET_URL`, `LOR_DATED_TARGET_URL`, `LOR_ARCHIVE_TARGET_URL`, `LOR_BACKUP_TARGET_URL`, `LOR_DATED_BACKUP_URL`) with fresh private `HOME`, local Node 22 / PostgreSQL 18 `PATH`, and `LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1`:

- `vitest.topic-helper.config.ts`: 2 files, 30 tests passed (`helper.test.ts` 16, `helper-admission.test.ts` 14).
- `vitest.installed-topic-writer.config.ts` (`admission.test.ts`, `writer.test.ts`, `interruptions.test.ts`): 3 files, 124 tests passed.
- `vitest.page-archive.config.ts` (run immediately after): 2 files, 34 tests passed.
- `vitest.dated-writer.config.ts` (`tests/dated-writer/journal.test.ts`): 1 file, 11 tests passed.
- `tsc --noEmit`: passed with no errors.
- Independent edge-case checks from outside the checkout via a temporary installed `lor-topic` symlink (followed immediately by `vitest.page-archive.config.ts`, 34 tests passed):
  - Extracted and executed the verbatim Bash recovery blocks from `docs/lor-topic.md` against a real displaced draft on `projects/maps/observatory` (`files-status`, `resolve-files`, `reconcile`, `lor-topic review`).
  - Verified format 2 installations refuse non-enrolled addition slugs as `not enrolled`, and root/reserved-family slugs refuse cleanly.
  - Verified format 3 ordinary pending publication (`after-journal`), disabled `lor_topic_guard` trigger, tampered `admission_digest`, and reversed state after `removeGuards` each refuse cleanly without leaking vault paths or bodies.
  - Verified `--help` output matches the updated contract and links in `docs/lor-topic.md` resolve to existing headings in `docs/topic-admission.md` and `docs/installed-topic-writer.md`.

### Not checked

Application serving integration (`lor-quzl`), scheduled backup integration (`lor-7c95`), final removal of the temporary warning in `docs/topic-admission.md`, production build/release exercise (`lor-ylym`), live config/data, and deployment remain outside this item's scope.

No findings.
