---
schema: atelier.item
schema_version: 3
id: lor-7c95
title: Restore the reviewed additions, earlier topic backups and later SQL edits without either source
status: in_review
mission: lor-ovu6
labels: []
priority: medium
blocked_by:
- lor-prmg
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Ad6e88537-362b-4720-a3f9-93a568bd13b5
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T08:29:37.213Z
---

## Goal

Restore a settled extension and its on-disk work with the same confidence
as the original topics. Do not certify a set with incomplete membership
or mix the last Git projection with later SQL after reversal.

## Ready for review

- [x] Use `validateTopicEvidence` in scheduled capture, `verifyHistory`
  and restore. Verify SQL 3 and disk 2 in the new matched format. Test the
  [accepted formats](../../missions/lor-ovu6/decisions.md#accepted-storage-formats).
- [x] Use the same transition validator and path function as the publisher.
  Verify settled admission history and membership evidence on capture,
  offline read and restore. Require both anchored exclusions before
  restoring files. Include a cancelled first reservation in format 3 and
  prove the next ordinary capture and resume policy.
- [x] Run the scheduled entry with otherwise valid settings. Show pending
  admission, missing evidence, damaged history, malformed directory state
  and a moving editor refuse before success or rotation. Keep a positive
  control for each older supported format.
- [x] With both sources absent, restore and validate settled additions and
  an interrupted ordinary save. Preserve an extra draft, a displaced file,
  empty directories, the journal session, all versions, membership evidence
  and exact receipts. Reject bad metadata, unsafe paths, locale mismatches
  and occupied destinations.
- [x] Exercise another extension on a relocated active copy. Reverse the
  enlarged group, save an ordinary SQL edit and a journal change, capture
  again and restore. Compare every table and prove inactive history cannot
  replace either edit.
- [x] Document supported formats, gates and recovery limits. Run the backup
  suite immediately before archive regression, plus affected writer suites
  and typecheck.

## Scope

Own the scheduled command and offline recovery. Keep compatibility with
dated-only and pre-extension matched sets. Use the shared transition and
path validator. No automatic replay of an uncertain admission.

## Report

### Original submission

Settled additions and a cancelled first reservation can now be captured by the
scheduled command and recovered without either source. SQL format 3 uses
`lor-page-backup-2`, with strict admission authority and a constrained relative
empty-directory inventory. Dated format 1 and frozen `lor-page-backup-1` retain
their existing metadata and recovery behavior.

Scheduled capture discovers and validates SQL membership evidence before using
`captureTopicVault` with `expanded: true`. It refuses pending admission and
invalid evidence before success or rotation. Offline verification and restore
share the publisher's transition validator and `topicPath`, compare settled
approvals against every Git candidate and require both anchored exclusions
before placing expanded files. Restore keeps the entire SQL inventory and
rebinds only the new target's locations and directory identities. Inactive
history never projects over later SQL.

The expanded recovery trial preserves an extra unrecognized draft, displaced
bytes, empty directories, original sparse history, exact publication receipts,
topic and journal sessions, and a synthetic phone-note receipt from migration
0021. It restores with source SQL denied and the source vault absent, admits a
second list on the relocated active copy, reverses, saves later SQL and journal
edits, and restores again with both prior sources denied. All tables are compared.
First cancellation, ordinary capture afterward, stale resume refusal and a fresh
approval are exercised separately. Scheduled and offline negative cases cover
missing evidence, member/constraint damage, bad history, unsafe paths, disk
version confusion, malformed directories, moving files/empty directories, locale
mismatch and occupied destinations. Earlier formats remain positive controls.

Validation passed serially with the assigned disposable PG18 databases, a
private test home, explicit source/target URLs and env/jobs/boot disabled:

- `vitest.installed-topic-writer.config.ts`: 140/140.
- `vitest.dated-writer.config.ts`: 110/110.
- `vitest.mixed-page-recovery.config.ts`: 1/1.
- `tests/topic-admission.test.ts`: 24/24.
- `tsc --noEmit`: passed.
- Final `vitest.page-backup.config.ts`: 85/85, including the locale cluster.
- Immediately afterward, `vitest.page-archive.config.ts`: 34/34.
- `git diff --check` and `atelier check`: passed.

An earlier full run passed expanded and legacy recovery but the locale tablespace
copies exhausted the host's shared tmpfs (`No space left on device`). The final
full backup and archive pass used a fresh short mode-0700 disk-backed `TMPDIR`,
selected before the private test `HOME`. No shared files were removed and no
test was skipped. The storage requirement is documented for future runs.

The command-line interfaces and typed verify/restore/validate signatures are
unchanged. `verifyHistory` adds an optional seventh `recoveryFormat` argument
after its existing admission argument. No shared publisher or application code
changed. Only the final capture/refusal and rotation block changed in the shared
interim test; its title, initialization and other gates are intact. Separate
operator documentation is in `docs/topic-admission-backup.md`.

Serving and the author command remain separate integration items. The reversal
trial calls the ordinary SQL writer inside a transaction after deactivation and
guard removal, because the application still deliberately gates format 3 on this
branch. No application release, build, live configuration, production data,
network service, device, independent review, push or merge was part of this item.
Readers and editors must still be drained for a guaranteed capture. Exact
cancellation evidence requires a matched set; hashes do not authenticate an
untrusted set. Review and release acceptance remain with the mission lead.

### A restored installation must accept its next approval

The original capture accepted an intact admission row after the table
lost its primary key. A future approval then had no usable conflict
target. A separate restore failed on a long empty directory after it
had already created the target vault. Both failures were reproduced on
disposable fixtures before the fix.

The follow-up in `9dda8a40` compares the actual singleton key and its
index, including immediacy and validity. Capture locks the evidence
table with the other writer controls and reads the file list once.
Restore checks directory paths against the destination before writing.
The [runbook](../../../docs/topic-admission-backup.md) gives the
directory grammar and the recovery limits. The trial now checks all
three database roles before opening any pool. Reusing the source URL
as the spare would have let fixture cleanup empty the source.

This addresses all three points in [the first review](reviews/1-txem.md).
The author command has since landed. The serving item and integrated
production exercise remain separate. The shared evidence check also
applies to installed operations, including a first cancellation.

Rechecked with Node 22, isolated disk-backed `HOME` and `TMPDIR`, boot
and jobs disabled and the three distinct migrated PostgreSQL 18 test
databases. Commands ran serially. For each named configuration use
`node node_modules/vitest/vitest.mjs run --config` followed by its name.

- `vitest.page-backup.config.ts` passed 87, including all locale and
  tablespace checks. `vitest.page-archive.config.ts` passed 34 immediately
  afterward.
- `vitest.installed-topic-writer.config.ts` passed 154, followed directly
  by the same 34 archive tests.
- `vitest.installed-page-serving.config.ts` passed 38.
- `vitest.config.ts --no-file-parallelism` passed 473.
- `node node_modules/typescript/bin/tsc --noEmit` passed.

Dropping the key now prevents a completed capture. Validation after
restore rejects a missing, unrelated or deferred key and accepts a
renamed equivalent key. An immediate competing evidence write refused
with `55P03` while the dump was held open. The long-directory failure
leaves the target path absent and the database empty.
