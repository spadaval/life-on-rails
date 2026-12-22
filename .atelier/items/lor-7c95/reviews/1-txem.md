---
schema: atelier.review
schema_version: 3
round: 1
commit: 61b54f2ec37e2fe627818bb1909965130ed7a160
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A37e9b21c-4bd4-45c2-8ab0-0616fd98fa7d
model: null
verdict: approve
created_at: 2026-12-20T11:48:35.932Z
---

## Summary

Reviewed `main...61b54f2ec37e2fe627818bb1909965130ed7a160` against the `lor-7c95`
brief and the `lor-ovu6` decisions across `scripts/backup-postgres.ts`,
`scripts/page-backup.ts`, `scripts/page-backup-history.ts`,
`tests/installed-topic-writer/admission.test.ts`,
`tests/page-backup/admission.trial.ts`, and `docs/topic-admission-backup.md`.

Verified by code audit and independent execution:

- **Refusal before mutation or rotation:** `scripts/backup-postgres.ts` calls
  `discoverTopicEvidence` and refuses pending admissions, missing/altered
  evidence, dropped format constraints, and trial ownership before creating a
  capture directory or rotating prior backups. `scripts/page-backup.ts` writes
  `COMPLETE.json` only after before/after verification of SQL controls,
  admission evidence, files, and captured directory inventory; `restorePageBackup`
  validates set integrity, distinct target locator/vault, canonical absent
  destination, locale compatibility, full offline `verifyPageBackup`, and target
  DB emptiness (with `row_security = off`) before creating the target vault or
  running `pg_restore`.
- **Identity, guards, and metadata:** SQL control format 3 (`lor-page-backup-2`)
  is kept distinct from disk format 2 and legacy format 2 (`lor-page-backup-1`)
  and dated format 1 via `validateTopicEvidence`, strict Zod schemas, and dump
  table-list checks (`lor_topic_writer.admission` required iff
  `lor-page-backup-2`). `verifyHistory` uses the publisher's shared
  `validateTopicTransition` and `topicPath`, checks baseline vs. `initial`
  evidence, checks every approval record's parent and `priorMembers`, and checks
  exact agreement between Git manifest admissions across all candidates and
  settled SQL admission records. Active topic/dated guards are verified before
  capture and before rebinding on restore.
- **Interrupted publication, relocation, cancellation, and reversal:** Verified
  both anchored exclusions (`/<prefix>/topics/` and `/<prefix>/authored/`) are
  installed and checked before placing expanded files; interrupted ordinary
  saves preserve `.draft`/`.next` recovery copies, displaced drafts, extra
  unrecognized files, empty directories, sessions, sparse versions, and exact
  receipts; first cancellation stays format 3 / `lor-page-backup-2`, permits
  ordinary captures, refuses stale resume, and accepts a fresh approval;
  relocated active copies support a second disjoint admission; and reversal
  preserves later ordinary SQL edits and journal edits across capture/restore
  without projecting frozen inactive Git history.
- **Interim gates:** Confirmed app/helper gates remain untouched on this branch
  and only the final backup block of the shared interim test in
  `tests/installed-topic-writer/admission.test.ts` was updated for settled and
  cancelled format-3 captures while keeping `pending` refused.

Independent serial validation passed with a dedicated synthetic PostgreSQL 18
cluster (`PGHOST`, expanded `DATABASE_URL`, `LOR_TEST_DATABASE_URL`,
`LOR_*_SOURCE_URL`, `LOR_*_TARGET_URL`, `LOR_DATED_BACKUP_URL`,
`LOR_BACKUP_TARGET_URL`, `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`,
`LOR_TEST_SKIP_BOOT=1`, private mode-0700 disk-backed `HOME` and `TMPDIR` for
backup/archive, and `TMPDIR` on the default temporary path for
`tests/mixed-page-writer/recovery-fixture.ts` due to its existing path prefix
check):

- `tsc --noEmit`: passed
- `tests/topic-admission.test.ts`: 24/24 passed
- `vitest.installed-topic-writer.config.ts`: 140/140 passed
- `vitest.dated-writer.config.ts`: 110/110 passed
- `vitest.mixed-page-recovery.config.ts`: 1/1 passed
- `vitest.page-backup.config.ts`: 85/85 passed (`recovery.trial.ts` 53,
  `admission.trial.ts` 21, `locale.trial.ts` 11 including disposable PG18
  clusters)
- `vitest.page-archive.config.ts` (run immediately after `page-backup`): 34/34
  passed
- `git diff --check` and `atelier check`: passed

## Size

- **Complexity:** medium — integrates format-3 admission evidence, dual-subtree
  protection, and captured directory inventory across scheduled backup, offline
  verification, and relocation without altering shared publisher core.
- **Value:** high — required for the `lor-ovu6` outcome so settled additions,
  cancellations, and post-reversal SQL edits can be backed up and restored
  offline with the same guarantees as original topics.
- **Risk of merging it:** low — legacy dated format 1 and `lor-page-backup-1`
  paths remain intact and verified, interim app/helper gates are untouched, and
  refusal/recovery invariants are covered end-to-end.

## Finding 1: Useful: `restorePageBackup` path-length preflight omits `topicDirectories`

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: Implemented in 5ac4eb5a. Restore checks topicDirectories along with both file lists against the destination path limit before creating anything.

In `scripts/page-backup.ts`, `restorePageBackup` checks
`Buffer.byteLength(path.join(options.repository, name)) < 4096` for
`info.datedFiles` and `info.topicFiles` before creating `options.repository`,
but does not include `info.metadata.topicDirectories` in that preflight (and
`verifyDirectoryInventory` relies on `parseDatedFileState`, which checks
character grammar rather than segment/path byte lengths). If a `lor-page-backup-2`
set carried an empty directory near the 4096-byte boundary that fit under
`TMPDIR` during `verifyPageBackup` but exceeded 4096 bytes under a longer
`options.repository`, `populate` would fail partway through after creating the
target vault directory. Adding `...(info.metadata.topicDirectories ?? [])` to
the destination length preflight would close that edge case cleanly.

## Finding 2: Useful: `readSet` decodes `topic-files.json` twice and `control` skips a `SHARE` lock on `lor_topic_writer.admission`

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: Implemented in 5ac4eb5a. readSet decodes the topic file list once and control locks the format 3 admission table in SHARE mode.

In `scripts/page-backup.ts`:
1. `readSet` decodes `topic-files.json` inside the `if (matched)` validation
   block and then reads and decodes it a second time when constructing its
   return object. Reusing the already-decoded `Map` avoids redundant work and
   removes any window between validation and return.
2. `control(tx, true)` takes `LOCK TABLE ... IN SHARE MODE` on
   `lor_topic_writer.control` and `lor_topic_writer.member`, but not on
   `lor_topic_writer.admission` when present. Normal writers are already
   serialized by the topic advisory lock and `capturePageBackup` re-compares
   `beforeT.admission` against `afterT.admission`, so locking
   `lor_topic_writer.admission` in `SHARE` mode when format 3 is present is a
   small defense-in-depth improvement against out-of-band SQL edits between
   `beforeT` and `pg_export_snapshot()`.

## Finding 3: Useful: Document the lowercase ASCII directory-name constraint for format-3 backups

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: Documented in 5ac4eb5a. The topic admission backup guide names the lowercase directory rule and gives rejected characters.

In `scripts/page-backup.ts`, `verifyDirectoryInventory` validates every
captured directory under `<prefix>/topics` and `<prefix>/authored` against the
publisher's directory grammar (`[a-z0-9-]+` segments). While unrecognized files
inside those folders may use broader UTF-8 names (spaces, uppercase, non-ASCII),
any subdirectory with uppercase letters, spaces, or underscores causes scheduled
format-3 capture to refuse. `docs/topic-admission-backup.md` refers to
"constrained empty directories" and "unsafe directory state" without stating the
`[a-z0-9-]+` segment rule; noting that constraint explicitly would help
operators resolve a refusal on an unrecognized folder name.
