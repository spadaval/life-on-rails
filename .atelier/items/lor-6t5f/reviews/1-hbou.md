---
schema: atelier.review
schema_version: 3
round: 1
commit: 100847bd8013d21df3e6b5e017a71332fe2a460b
reviewers:
- thread:delegated-task:command%3Amcp%3Ad0e25243-590f-4c13-b6a7-5e77e52e6125%3Adelegate-task%3A0ec32b13-8b47-4277-8fa6-e8b7fc5d13dd
model: null
verdict: approve
created_at: 2026-12-22T08:45:56.591Z
---

## Summary

Reviewed `main...100847bd8013d21df3e6b5e017a71332fe2a460b` against the `lor-6t5f` brief, all seven Ready-for-review criteria, the mission decisions in `.atelier/missions/lor-lg93/decisions.md`, and the scope boundaries:

- Inspected all new and modified implementation, documentation, and test files, including `scripts/subject-links.ts`, `scripts/subject-boundary.ts`, `scripts/topic-admission.ts`, `scripts/page-writer-core.ts`, `scripts/page-backup-history.ts`, `scripts/page-backup.ts`, `scripts/dated-backup.ts`, `scripts/backup-postgres.ts`, `scripts/lor-topic.ts`, `src/server/memory/subjectControl.ts`, `src/server/memory/pageServing.ts`, `src/server/memory/client.ts`, `src/server/memory/pages.ts`, `src/server/memory/entities.ts`, `src/server/graph.ts`, `src/server/intents.ts`, `src/server/people.ts`, `src/server/work.ts`, `src/server/boot.ts`, `docs/subject-notes.md`, `docs/topic-admission.md`, `docs/page-backup.md`, `tests/subject-admission.test.ts`, `tests/installed-topic-writer/subject-fixture.ts`, `tests/installed-topic-writer/subject-worker.ts`, and `tests/installed-topic-writer/subjects.test.ts`.
- Verified the subject admission lifecycle (`inspectSubjectAdmission`, `approveAdmission`, `admissionStatus`, `cancelAdmission`, `resumeAdmission`, `admissionFiles`) on `PageWriter`: test-only gating (`testSubjects` with `_test` database, `LOR_ENV_FILE=/dev/null`, and `LOR_NO_JOBS=1`), lock ordering (topic advisory lock, dated advisory lock, `entity` then `intent` rows by UUID, then `page` and `page_version` locks), drain checks, format 2 and format 3 upgrades to SQL control 4 and admission singleton 2, first-cancellation retention, later unbound admissions, exact prior-result replay across renames/transfers/interrupted edits, and post-reservation rename tolerance.
- Verified `subjectLinks`, `subjectTextSnapshot`, `admissionText`, `checkSubjectConstraints`, `checkLiveLinks`, and `validateTopicTransition`: microsecond UTC `created_at` incarnation checks without JS `Date`, rejection of forks/gaps/cycles/kind changes/duplicate targets/cancelled or pending transitions, immutability of reviewed inputs, null bindings in Git page entries with `UPDATE`-only projection for subject pages, shared online/offline ancestry and SQL group verification, and refusal of Git-only subject rebuild before writing.
- Verified `verifySubjectControl` and `registerSubjectLocation` (`src/server/memory/subjectControl.ts`), `lookupSubjects` (`scripts/subject-links.ts`), and `topicOmissions` (`scripts/topic-admission.ts`) for dependent items, including single-slot PG18 independent socket probing without trusting control-row locators.
- Audited temporary format-4 refusals (`scripts/subject-boundary.ts`) across startup, serving discovery, warmed/cached topic and dated handles (`PageWriter.mutate` inside the mutation lock to avoid single-connection deadlock), direct page reads/writes, subject-bearing creates outside nested slugs, outer entity/deletion/worker/card/people entry points, `lor-topic`, and standalone dated and matched backups (`scripts/dated-backup.ts`, `scripts/page-backup.ts`, `scripts/backup-postgres.ts`).
- Inspected and ran the isolated fresh-cluster verification script from this checkout against network-isolated disposable PostgreSQL 18 databases: `tsc --noEmit` passed (`Types ok`), `tests/subject-admission.test.ts` passed (`5/5`), focused `tests/installed-page-serving/admission.test.ts` coordination checks passed (`2/2`), `tests/installed-topic-writer/subjects.test.ts` passed (`34/34`, including 15 process-kill boundaries and competing transactions), `vitest.page-archive.config.ts` passed immediately afterward (`34/34`), and all 3 migration journals were retained.
- Did not re-run the remaining suites reported in the item report (full pure, ordinary DB, full installed serving, remaining installed topic writer, original topic writer, dated writer, mixed publishers, topic memory, and matched backup suites), as they were outside the focused verification script.

## Sizing

- **Complexity:** high — introduces SQL control format 4, admission evidence format 2 with ordered link-transition replay, shared `subjectTextSnapshot` and constraint validators, `verifySubjectControl`, and temporary format-4 refusal gates across serving, operational, helper, and backup entry points.
- **Value:** high — establishes the shared identity, evidence, ownership, omission, and projection contracts required by all subsequent items in mission `lor-lg93`.
- **Risk of merging it:** low — explicit subject admission remains strictly test-only (`testSubjects` on isolated `_test` databases), all application, operational, worker, helper, and backup entry points fail closed on format-4 traces, and existing format 2/3 behavior is preserved.

No findings.
