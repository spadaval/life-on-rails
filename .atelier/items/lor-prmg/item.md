---
schema: atelier.item
schema_version: 3
id: lor-prmg
title: Protect an existing note from competing SQL writes as it joins the installed topic history
status: changes_requested
mission: lor-ovu6
labels: []
priority: high
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A117a4d3e-83f8-4140-97be-971ed994fb8c
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T08:29:31.696Z
---

## Goal

Move exactly the operator's reviewed existing notes into the installed
history. A second SQL client cannot change a selected page after the
reservation. A stopped operator can prove what happened and finish in
a fresh process without rewriting the journal, making an edit or losing
a file.

## Ready for review

- [x] Supply `validateTopicEvidence` and replace the SQL constraint on the
  first reservation. Test all supported versions and invalid pairs in the
  [accepted formats](../../missions/lor-ovu6/decisions.md#accepted-storage-formats).
- [x] Show read-only inspection, explicit approval, status and resumption
  in a synthetic installation. Include two additions on separate runs, a
  nested draft, an unbound project and a similar unselected page. Reject
  missing or changed inputs, bindings, digest pages, excluded families and
  an unsafe or occupied destination.
- [x] Commit the exact reviewed reservation under ordered locks. Show that
  a competing save either wins before revalidation or refuses after
  reservation. Check ID and slug protection, direct SQL and a previously
  opened client. No repair of a pending journal or gain in authority.
- [x] Stop before and after reservation, marker, ref, displaced file,
  synchronization, SQL commit and reply. Recover in a fresh process. Show
  the recovery command for a raced file and a safe exit before publication.
  Replay the same approval exactly once and reject changed retries.
- [x] Keep the reservation under the format 3 control and admission digest.
  Test cancellation before allowPublication, refusal after it, stale
  resume, and repeated, lost-reply and cancelled approvals. No ordinary
  open, observation, reconciliation or capture finishes the extension.
  Verify the typed transition during live and offline history checks.
- [x] Verify both path trees, extended rebuild, restoreGuards and inactive
  removeGuards. On a nested addition exercise filesStatus, beginSession,
  endSession, reviewFile, importReviewed and resolveFiles. Preserve an open
  original-topic session with a separate unpublished draft.
- [x] Share a strict history validator and file mapping with recovery.
  Preserve initial enrollment evidence, prior pages, receipts, sessions and
  drafts. Check sparse versions, microseconds, Unicode, CRLF, a large body,
  altered history and a dirty unrelated index. Reject ordinary membership
  changes.
- [x] Show exact reads and an edit through the installed operator. Reverse
  and check newer SQL, a stale handle and the journal. Show interim refusal
  in pageServing, client, getNotes including fallback, lor-topic and
  backup-postgres.sh with valid settings and real calls.
- [x] Document the operator recovery path, evidence fields, rebind behavior
  and typed integration hooks. Keep earlier installations and existing
  writer tests working. Typecheck and run the affected suites.

## Scope

Own the installed publisher and guard, file and history contracts. Keep
the original ref, baseline, private topic subtree and journal settings.
Use the [agreed decisions](../../missions/lor-ovu6/decisions.md#decisions).
Own the interim refusals in the app, CLI and scheduled backup. Publish
the shared transition validator, membership discovery and one path
function before handing the final behavior to their separate items.

## Report

Exactly the reviewed existing notes can now join the installed topic history
without creating a page edit. Reservation commits their ID and slug guards
before publication. Only the matching operator can resume it. The journal,
original baseline and enrollment pin stay independent and unchanged.

### Implementation

- `scripts/topic-admission.ts` publishes the strict approval, evidence and
  transition schemas, canonical `admissionDigest`, `validateTopicEvidence`,
  `discoverTopicEvidence`, `validateTopicTransition`, `possibleTopicMember`
  and the single `topicPath` mapping. Live and offline history use the same
  transition validator and compare admissions with independent SQL evidence.
- The first reservation atomically replaces `CHECK(format=2)` with
  `CHECK(format=3)`, stores the admission singleton and control digest, and
  registers exactly the selected members. Marker and file state stay at 2.
  Initial installations remain at 2; journal SQL and disk remain at 1,
  including an empty initial journal. Invalid version pairs refuse.
- The installed API and `topic-pages.ts` expose inspection, explicit approval,
  read-only status, exact resume, cancellation, pending-file inspection and
  observed file resolution. Cancellation is allowed only before publication
  preparation and retains format 3 plus its cancelled approval record.
  Reused, changed, cancelled and lost-reply requests are distinguished.
- Additions use `authored/<original-slug>.md` under the existing prefix.
  Both literal exclusions and empty indexes are checked. Nested file sessions,
  review, import and retained draft resolution work through the installed API.
  Capture returns relative directory inventory, including empty directories.
  After verifying format 3, backup callers pass `expanded: true`, including
  after first cancellation. Legacy capture keeps its original topic scope.
- Rebuild reconstructs completed admissions on an explicitly rebound copy.
  Exact cancellation records require a matched SQL set. Guard repair refuses
  pending or invalid authority. Inactive repair and removal require the ref
  and marker to agree with reversal and preserve later SQL edits.
- Temporary gates in serving, client, Notes, the author helper and the actual
  scheduled backup command refuse format 3 traces. Final serving, matched
  backup format 2 and author-command integration remain with their own items.
  This intermediate revision must not be deployed.

The full operator recovery path, evidence fields, rebind behavior, commands that
work outside the checkout, and typed integration hooks are in
`docs/topic-admission.md`. The installed writer and product documents link it.

### Evidence

Synthetic tests preserve complete snapshots across two disjoint admissions,
including sparse versions, microseconds, Unicode, CRLF and large existing text.
They retain an original receipt, an open original-topic session, a separate
unpublished draft, an unrelated staged index and a journal draft. Selected
bindings, digest changes, stale history, missing rows, invalid purposes, unsafe
paths and occupied destinations refuse before reservation.

Fifteen process-kill boundaries cover reservation, marker preparation, ref,
file preparation, displacement, linking, synchronization, SQL commit and reply.
Fresh processes resume the exact approval, including file recovery. Normal
open and observation do not finish pending admission. A self-consistent forged
Git declaration fails both live and offline checks without its SQL approval.

Two default-isolation pools exercise both sides of reservation. A real SQL save
waits on the held page-table lock and receives PostgreSQL refusal `55000` after
reservation commits. Direct ID, slug and version writes also refuse. An earlier
repeatable-read transaction is refused at the operator drain check. Operators
must stop clients, end every older transaction and keep clients stopped through
completion or cancellation; a newly started stale snapshot cannot be repaired
by these triggers. The runbook states this practical boundary explicitly.

Compatibility checks found and corrected expanded dispatch through damaged
legacy topic tables, a trial-reader deadlock caused by acquiring the installed
lock without installation traces, and traversal of the authored tree during a
legacy capture. Existing regression cases pass after those cause-level fixes.

All checks ran serially with private temporary homes, the specified local
binaries and PATH, and `LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1
LOR_TEST_SKIP_BOOT=1`. Only the guarded, pre-existing source, recovery and backup
test databases on `$PGHOST` were used. Backup fixtures preserve migration records
and sequences; archive tests followed backup checks immediately.

| Check | Result |
| --- | --- |
| Pure baseline | 50 files, 446 tests passed |
| Installed writer full suite | 4 files, 116 tests passed |
| Additional admission and compatibility checks | Focused runs of 4, 9 and 3 tests passed |
| Installed page serving | 2 files, 38 tests passed |
| Scheduled backup and recovery | 2 files, 57 tests passed |
| Archive after backup checks | 2 files, 34 tests passed on each run |
| Earlier topic writer | 2 files, 27 tests passed |
| Dated writer, file and backup contracts | 6 files, 110 tests passed |
| Mixed writer | 3 files, 37 tests passed |
| Final pure suite | 51 files, 467 tests passed |
| Final local TypeScript check | Passed |
| Intended staged diff and whitespace | Checked |

### Commits and handoff

- `09224ace1f9c16377d3069372b6f9a533b54ec7a` defines admission evidence and paths.
- `9b0e39fd002dffe65cf909511f7ccc6618bc4ddb` implements reservation, publication,
  recovery, expanded guards and the coordinated temporary gates.
- `9be2a21023a09ec2b19e4cff2c2c3cbf11503162` preserves earlier writer behavior,
  strengthens recovery checks and documents the operator contract.

### Rechecking interrupted admission

A reservation now fails before it can lock the group to a damaged
enrollment pin. On reopen the publisher verifies the SQL authorization
for the complete candidate history before it advances a prepared ref or
settles the marker. On exact resume it checks the marker's original
baseline too. Restoring just an older SQL state or moving a recorded
working or private directory now leaves the surviving evidence in place.
The tests replace the missing original and then complete the same work.

`12e5bef3` includes the fixes for [the first review](reviews/1-hgb6.md).
The helper check now uses a valid test configuration. Both commands
first succeed against the legacy installation. During reservation, after
cancellation and after publication they refuse without producing or
rotating backups. The evidence validator rejects invalid format values
even when they are zero or the empty string. Pending admission cannot
pass validation with the new backup format either.

Replaying the first approval after a second one now returns the first
revision's members. The tests also cover an unselected SQL neighbor,
resolution of a nested draft and a pending journal that admission must
leave untouched.

`1b9a725e` integrates the [phone receipt](../lor-i1a0/item.md#report)
and the restore checks on main. It keeps phone discovery on the caller's
transaction and checks for expanded ownership on other eligible slugs.
The server accepts the root inbox independently of the topic lock.

`d8e7d602` records the private file state before publishing the initial
Git baseline. Reopening after interrupted enrollment refuses a missing
identity even before SQL has a baseline. An exact retry of an older
approval now verifies the settled history while a subsequent approval
is pending, including after the ref moved. The retry never advances or
repairs the later approval. A rewound ref still refuses.

### Integrated checks

On `d8e7d602` typechecking and all 944 tests passed. To repeat,
run `node node_modules/typescript/bin/tsc --noEmit`, then
`node node_modules/vitest/vitest.mjs run` with the same environment as
above. Run each named configuration separately with `--config`. All
three disposable databases have the 22 migrations through
`0021_note_receipt`. Run the archive suite immediately after backup.

| Test configuration | Passed |
| --- | ---: |
| `vitest.config.ts` | 472 |
| `vitest.installed-topic-writer.config.ts` | 140 |
| `vitest.installed-page-serving.config.ts` | 38 |
| `vitest.dated-writer.config.ts` | 110 |
| `vitest.topic-writer.config.ts` | 27 |
| `vitest.mixed-page-writer.config.ts` | 37 |
| `vitest.mixed-page-recovery.config.ts` | 1 |
| `vitest.page-backup.config.ts` | 64 |
| `vitest.page-archive.config.ts` | 34 |
| `vitest.topic-memory.config.ts` | 21 |

`db72461c` brings in the approved Android client and its updated legacy
capture check. On that merge `LOR_NOTE_NODE_BIN=<Node 22 bin directory>
bash tests/note-capture/run.sh all` passed typechecking and 110 tests on
its own temporary cluster, including the saturated connection pool.

Keep serving, backups and the author helper gated on expanded installations
until [the dependent work](../../missions/lor-ovu6/mission.md) is complete.
These checks used synthetic data. They do not exercise an installed phone,
a production bundle or a live writer switch.


### Responses

- 1-hgb6.1: fixed in 12e5bef3942c503bcb16070ac7498f74e777f5f7
- 1-hgb6.2: fixed in 12e5bef3942c503bcb16070ac7498f74e777f5f7
