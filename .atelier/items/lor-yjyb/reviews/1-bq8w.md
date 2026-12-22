---
schema: atelier.review
schema_version: 3
round: 1
commit: 723938eff03024adaa9860d40c010fee95ea8b10
reviewers:
- thread:delegated-task:command%3Amcp%3Ad0e25243-590f-4c13-b6a7-5e77e52e6125%3Adelegate-task%3A8b5dcd6f-32df-4399-9f97-603642c05f0b
model: gemini-4-neon
verdict: approve
created_at: 2026-12-22T12:04:29.412Z
---

## Summary

Reviewed `main...723938eff03024adaa9860d40c010fee95ea8b10` against the mission decisions in [decisions.md](../../../missions/lor-lg93/decisions.md#evidence-and-compatibility) and every Ready-for-review criterion in [item.md](../item.md).

### Sizing

- **Complexity:** medium — wires SQL control format 4 and matched backup format `lor-page-backup-3` through [backup-postgres.ts](../../../../scripts/backup-postgres.ts), [page-backup.ts](../../../../scripts/page-backup.ts), [topic-admission.ts](../../../../scripts/topic-admission.ts), and [subject-links.ts](../../../../scripts/subject-links.ts), adds the subject recovery trial [subjects.trial.ts](../../../../tests/page-backup/subjects.trial.ts) with shared fixture [admission-fixture.ts](../../../../tests/page-backup/admission-fixture.ts), and updates recovery documentation.
- **Value:** high — required by the mission outcome so matched backups capture and prove current subject links, operational tables, phone receipts, and retained versions independently of the original approval before any relocation or rebind.
- **Risk of merging it:** low — explicit subject admission remains test-only, application startup and work dispatch still refuse SQL format 4, older dated (`1`) and matched (`lor-page-backup-1`, `lor-page-backup-2`) formats retain their existing schemas and checks, and capture/restore fail closed before writing `COMPLETE.json` or rebinding either location.

### What was checked

- Code audit of every changed file in `main...723938eff03024adaa9860d40c010fee95ea8b10` together with [page-backup-history.ts](../../../../scripts/page-backup-history.ts), [dated-backup.ts](../../../../scripts/dated-backup.ts), [dated-files.ts](../../../../scripts/dated-files.ts), [page-writer-core.ts](../../../../scripts/page-writer-core.ts), [installed-topic-writer.ts](../../../../scripts/installed-topic-writer.ts), [page-archive.ts](../../../../scripts/page-archive.ts), [subject-boundary.ts](../../../../scripts/subject-boundary.ts), and [page-backup.mjs](../../../../scripts/page-backup.mjs).
- Verified capture, offline verification, restore, and validation paths:
  - [backup-postgres.ts](../../../../scripts/backup-postgres.ts) and [page-backup.ts](../../../../scripts/page-backup.ts) drop the temporary `refuseSubjectInstallation` gate on backup only while leaving startup, work dispatch, and raw SQL helpers guarded.
  - [page-backup.ts](../../../../scripts/page-backup.ts) enforces `subjectControlSchema` (`format: 4`, `origin_database`, `database_identity`, `enrollment_pin`, `admission_digest`) and `SubjectEvidence` for `lor-page-backup-3`, locks `lor_topic_writer.admission`, rechecks `discoverTopicEvidence` and both `verifySqlGroup` projections inside the same exported repeatable-read snapshot used by `sqlInventory` and `pg_dump`, and requires `public.entity`, `public.intent`, and `public.note_receipt` in the SQL inventory for `lor-page-backup-3`.
  - [subject-links.ts](../../../../scripts/subject-links.ts) casts `entity.kind` and `intent.type` to `::text` in `lookupSubjects` so restored PostgreSQL enum type OIDs remain stable on `fetch_types: false` connections, and rejects forged `merge-detach` claims targeting already-enrolled text-only pages by ID or slug while preserving later admission of an ordinary SQL sibling.
  - `restorePageBackup` verifies the set, locale, empty destinations, `origin_database`, `admission` history, full SQL inventory, enabled guards, historical `subjectTextSnapshot` comparison (via `verifyHistory` / `validateTopicTransition`), and live SQL links (`discoverTopicEvidence` -> `checkLiveLinks` and `verifySqlGroup`) before rebinding files or updating `repository` / `database_identity`, and leaves `origin_database` / `marker.originDatabase` intact.
  - Reversed groups (`active = false`) keep the archived link map frozen without re-checking live SQL links or projecting Git over later SQL edits, and Git-only `PageWriter.rebuild` continues to refuse histories containing `lor-subject-admission-1` before touching SQL or files.
  - Documentation in [page-backup.md](../../../../docs/page-backup.md), [subject-notes.md](../../../../docs/subject-notes.md), and [topic-admission-backup.md](../../../../docs/topic-admission-backup.md) accurately describes the commands, formats, fixture environment variables, and recovery limits, and the diff contains no private data or personal paths.
- Executed the verified isolated PostgreSQL 18 review runner (SHA-256 `66c406288aec3f961cc65d48bf6669c26bb21c5f3a572a4ef359965444885d56`, network-isolated, non-superuser role, disposable databases; run on the round-1 metadata stub whose tree outside this review file matches `723938eff03024adaa9860d40c010fee95ea8b10`):
  - TypeScript typecheck (`tsc --noEmit`): passed (`Types ok`).
  - Focused [subjects.test.ts](../../../../tests/installed-topic-writer/subjects.test.ts) (`offline matched set|warmed|publishes the exact linked`): 3 passed, 31 skipped (34).
  - Page archive suite (`vitest.page-archive.config.ts`) immediately after writer tests: 34 passed (34).
  - Matched backup suites ([subjects.trial.ts](../../../../tests/page-backup/subjects.trial.ts) and [admission.trial.ts](../../../../tests/page-backup/admission.trial.ts)): 44 passed (44).
  - Page archive suite (`vitest.page-archive.config.ts`) immediately after backup tests: 34 passed (34).
  - All 3 disposable databases retained 22 Drizzle migrations.

### What was not checked

- Other suites cited in the item report (pure tests including [subject-admission.test.ts](../../../../tests/subject-admission.test.ts), legacy [recovery.trial.ts](../../../../tests/page-backup/recovery.trial.ts) and [locale.trial.ts](../../../../tests/page-backup/locale.trial.ts), full installed topic writer, installed serving, original topic writer, dated writer, mixed publisher/recovery, and topic memory) were not re-run because independent verification was scoped to the isolated runner above.

## Finding 1: Useful: `subjectLinks` omits later text-only admissions from `knownMembers`

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: Resolved in 691b601e9c4b. Each transition records the number of completed or cancelled admissions. Recovery rejects an earlier unbound page as the survivor’s page and still accepts its later admission.

In [subject-links.ts](../../../../scripts/subject-links.ts#L49-L103), `knownMembers` is initialized to `e.initial` and only refreshed inside `review(approval: SubjectAdmission, settled)`, while the replay loop skips `lor-note-admission-1` records because `TopicAdmission` carries no `subjectRevision`. If a text-only `lor-note-admission-1` settles after a `lor-subject-admission-1` and before a subsequent `merge-detach` transition (with no intervening `lor-subject-admission-1` between the text-only admission and the merge), `knownMembers` does not contain that text-only addition when `advance()` checks `merge-detach`, so a forged self-consistent `admission` + `admission_digest` naming that already-enrolled text-only page as `keptPage` would still be accepted.

In normal operation `lor_topic_guard` prevents an unbound member from holding `entity_id` and `mergeEntities` only records real SQL rows, so this does not break any Ready-for-review criterion and does not warrant changing the `TopicAdmission` / `SubjectEvidence` wire contract in this item. If stronger offline proof is desired for interleaved unbound additions, record the observed `subjectRevision` alongside `lor-note-admission-1` entries in `SubjectEvidence.records` so `subjectLinks` can advance `knownMembers` at the exact revision where each unbound admission settled.
