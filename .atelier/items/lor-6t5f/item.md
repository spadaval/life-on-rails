---
schema: atelier.item
schema_version: 3
id: lor-6t5f
title: Verify a subject and protect its note before publishing the first editable file
status: in_review
mission: lor-lg93
labels: []
priority: medium
blocked_by:
- lor-ylym
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T12:30:30.003Z
---

## Goal

A person can change their name without losing their page. An unrelated
row with the same UUID must not gain it on restore. Establish the shared
identity, evidence, ownership and projection contracts in
[the decisions](../../missions/lor-lg93/decisions.md#decisions).

## Ready for review

- [x] Add typed inspection, reservation, status, cancel, exact replay and
  resume on the same publisher. Check both original and prior admitted
  installations, including cancellations. Reuse the command safety,
  directory and interruption rules. Pin the original subject and exact
  text review. Refuse wrong table, kind, incarnation, stale label at
  reservation, duplicate target, mixed purpose, digest and reserved pages.
  A later label change alone must succeed.
- [x] Publish one marked child, preserving every earlier page, version,
  session, receipt, guard, pin and journal byte. Make the online and
  offline ancestry checks share the exact delta. Prove that the Git
  projection has no live binding and that writing, replaying, importing,
  reconciling or reversing text cannot change a SQL binding. Keep later
  unbound admissions working and replay earlier results exactly.
- [x] Publish and test a shared validator for SQL 4, the singleton admission
  row, control digest, disk 2 and the ordered link transitions in the
  decisions. Derive subjects independently of names. Require both the
  validated SQL map and real current subject rows before comparing
  normalized text. Verify constraints, guard installation and recovery.
  Refuse Git-only subject rebuild before writing.
- [x] Drain writers. Test a competing text save, contact change, project
  delete and pending file recovery. Kill the operator across reservation,
  marker, ref, file and projection boundaries. Preserve cancellation
  and prior-result semantics. Leave no unguarded membership and never
  promote a stale SQL or Git copy.
- [x] Keep explicit subject admission test-only. Refuse incomplete format 4
  support in ordinary serving, helper, worker, backup and direct operational
  readers and writers, including mixed and cached paths. Identify the
  temporary checks and publish validated APIs and fixtures for each
  dependent item. Test earlier controls, matched sets and journal behavior.
- [x] Share `subjectTextSnapshot` across marked admission, online and
  offline verification, ordinary projection and recovery. Compare the
  full linked approval, the Git page with null bindings and the live
  SQL page with a verified current link. Refuse a wrong link even when
  every other field matches. Prove mutations leave each original input
  intact.
- [x] Supply the transaction and pool identity check, subject lookup
  and omission scope. Gate subject-bearing creates even outside nested
  slugs. Keep temporary refusals at the outer entity, deletion, worker
  and card entry points until their owning items replace them.

## Scope

Use the installed mechanism. Do not change live entity operations,
task selection, sync, login, worker prompts or capture. Define the
narrow internal transition interface with its caller before enabling
it. No intermediate application may use this format for real data.

## Report

A subject can change its name after reservation without changing which
note belongs to it. An unrelated row created one microsecond later with
the same UUID fails verification. The [publisher contract](../../../docs/subject-notes.md)
records what inspection and recovery compare and which entry points
remain closed.

The linked approval stays on the admission commit. The page in Git has
both links clear. SQL holds the current relationship. One
[comparison](../../../scripts/subject-links.ts) checks the current links
before clearing them on a copy. An interrupted edit resumed against a
transferred page and preserved the successor. This case uses a test
transaction to simulate the transfer. It does not implement the entity
merge or project delete command.

[Process tests](../../../tests/installed-topic-writer/subjects.test.ts)
killed an operator at 15 boundaries from reservation through commit.
The two displacement cases retained the competing local draft during
explicit recovery. The completed record, original versions and journal
survived. A cancellation leaves the new SQL format in place. The
[pure tests](../../../tests/subject-admission.test.ts) cover replay,
changed identities, inconsistent history and withholding by slug or ID.

The broader checks caught an ordinary rebuild checking for pages before
insertion. Two focused failures also showed a dated backup completing
without its required topic history and an exact receipt retry refusing
a valid two-head journal. A rebuild now verifies the rows after inserting
them in the empty group and refuses subject history before writing.
Dated-only capture checks for topic ownership. Receipt retries use the
read-only inventory and leave the later publication untouched.

A single-connection serving test failed when a warm publisher tried to
borrow the connection already used for discovery. A queued edit could
not reach its own advisory lock. The format check now runs inside the
publisher's mutation transaction after it acquires that lock.
[Both shutdown and queued-edit cases](../../../tests/installed-page-serving/admission.test.ts)
then passed, including the full serving suite.

TypeScript passed. These checks used fictional
data and disposable PostgreSQL 18 clusters with no external network.

| Checks | Passed |
| --- | ---: |
| Pure | 482 |
| Ordinary database operations | 329 |
| Installed serving | 93 |
| Installed topic writer, including 34 subject cases | 192 |
| Original topic writer | 27 |
| Dated writer | 110 |
| Mixed publishers and mixed recovery | 37 and 1 |
| Topic memory | 21 |
| Matched backup | 87 |
| Archive immediately after installed writer and after backup | 34 each time |

Only a disposable test installation can add these notes. The existing installed
CLI cannot add a subject. Application, operational and backup callers
still refuse the intermediate format. No live data moved. Real merges
and deletes, reader availability, matched recovery and the compiled
release check remain with the following items.
