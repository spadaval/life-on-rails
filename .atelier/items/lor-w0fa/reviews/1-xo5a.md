---
schema: atelier.review
schema_version: 3
round: 1
commit: 0226d14d320849f07c3a54db2dcaa26fe2b6050e
reviewers:
- thread:delegated-task:command%3Amcp%3Ad0e25243-590f-4c13-b6a7-5e77e52e6125%3Adelegate-task%3A72f442c3-bcf4-4ba4-9a36-415b7952fea1
model: gemini-4-neon
verdict: approve
created_at: 2026-12-22T09:41:17.251Z
---

## Summary

Reviewed `main...0226d14d320849f07c3a54db2dcaa26fe2b6050e` against the mission decisions in [decisions.md](../../../missions/lor-lg93/decisions.md) and every item criterion in [item.md](../item.md).

### Sizing

- **Complexity:** medium — introduces transactional link transitions, outer lock ordering, and read-only projection visibility across [subjectControl.ts](../../../../src/server/memory/subjectControl.ts), [entities.ts](../../../../src/server/memory/entities.ts), [intents.ts](../../../../src/server/intents.ts), and [page-writer-core.ts](../../../../scripts/page-writer-core.ts), backed by shared test fixtures and 43 new integration cases.
- **Value:** high — required by the mission outcome so contact merges keep both notes and project deletes detach notes safely without losing concurrent edits or breaking ordinary SQL behavior.
- **Risk of merging it:** low — product admission remains disabled and format 4 remains gated at startup, serving, workers, helper, and backup; link transitions are guarded under the topic advisory lock with post-write verification and full rollback.

### What was checked

- Code review of all changed files in the diff: [subjectControl.ts](../../../../src/server/memory/subjectControl.ts), [entities.ts](../../../../src/server/memory/entities.ts), [intents.ts](../../../../src/server/intents.ts), [pageServing.ts](../../../../src/server/memory/pageServing.ts), [page-writer-core.ts](../../../../scripts/page-writer-core.ts), [subject-notes.md](../../../../docs/subject-notes.md), [subject-fixture.ts](../../../../tests/installed-topic-writer/subject-fixture.ts), [subject-writes.test.ts](../../../../tests/installed-topic-writer/subject-writes.test.ts), and [subjects.test.ts](../../../../tests/installed-topic-writer/subjects.test.ts), plus supporting contracts in [topic-admission.ts](../../../../scripts/topic-admission.ts), [subject-links.ts](../../../../scripts/subject-links.ts), [subject-boundary.ts](../../../../scripts/subject-boundary.ts), and [page-archive.ts](../../../../scripts/page-archive.ts).
- Verified lock ordering (`pg_advisory_xact_lock(190027, 1)` before subject `FOR UPDATE` in stable ID order before page `FOR UPDATE` in ID order), nested bare-transaction omission in `updateEntity`, single-statement writer exemption scoping and post-update `to_jsonb` row re-reads in `setLink`/`checkPage`, surviving-claim and lost-binding vetoes in `survivingClaims`/`changeSubjectLink`, and single-connection `PageWriter.verifySubjectProjection` without advancing refs or closing the caller pool.
- Executed the isolated PostgreSQL 18 verification runner (non-superuser role with hidden `unix_socket_directories`, no network, disposable clusters) against this checkout:
  - TypeScript typecheck (`tsc --noEmit`): passed (`Types ok`).
  - Installed topic writer subject suites (`subject-writes.test.ts` and `subjects.test.ts`): 77 passed (77).
  - Page archive suite (`vitest.page-archive.config.ts`) immediately after: 34 passed (34), with all 3 migration journals retained at 22 migrations.

### What was not checked

- Other suites listed in the item report (pure, ordinary database operations, installed serving, original topic writer, dated writer, mixed publishers/recovery, topic memory, and matched backup) were not run in this review because verification was scoped to the isolated typecheck, subject-writes, subjects, and archive runner.

No blocking or non-blocking findings. The implementation satisfies every Done when line and stays within scope.
