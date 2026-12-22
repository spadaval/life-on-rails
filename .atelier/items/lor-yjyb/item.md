---
schema: atelier.item
schema_version: 3
id: lor-yjyb
title: Restore the latest subject links with the text and reject a reused UUID
status: in_review
mission: lor-lg93
labels: []
priority: medium
blocked_by:
- lor-6t5f
- lor-w0fa
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T12:30:46.540Z
---

## Goal

A matched restore must prove which subject is current independently
of the original approval. Follow the
[evidence contract](../../missions/lor-lg93/decisions.md#evidence-and-compatibility)
before rebinding a checkout.

## Ready for review

- [x] Capture the scheduled command with active SQL 4 and matched
  format 3, including an initial cancellation and the complete ordered
  link history. Keep existing dated and both older matched sets
  readable. Inventory operational rows, phone receipts, protected trees,
  author sessions, drafts and both histories in one snapshot.
- [x] Restore to a new empty database and absent vault with both sources
  unavailable. Exercise a merge at a pending ordinary save, replay and
  later admission. Verify the original origin, current mapping, all
  retained versions and SQL inventory before any rebind. Prove a later
  save on a relocated copy preserves the current link.
- [x] Refuse pending admissions, missing transitions, inconsistent
  digests, impossible forks, wrong kind, table or incarnation, duplicate
  bindings, stale locale, nonempty destinations and damaged guards.
  Test a self-consistent stored checksum with bad semantic evidence.
  Capture refusal must neither complete an adoption nor rotate backups.
- [x] Reverse the group on a copy. Change SQL text and links, then restore
  again with the sources denied. Verify later SQL survives and the
  archived map stays frozen. Refuse Git-only rebuild with a subject
  history. Run backup followed directly by archive on disposable
  fixtures and document commands and recovery limits.
- [x] Compare the exact immutable approval and historical Git page
  through `subjectTextSnapshot`. Check restored current SQL links
  separately before any rebind. Include a rename, a transfer and a
  detached page whose former subject no longer exists.

## Scope

Preserve the existing distinct guarantees for active and reversed
writers. Do not invent a current subject by matching labels, provision
operational rows from Git or change the live timer.

## Report

A restored note follows the surviving contact, even when a save
stopped between the Git journal and SQL. A deleted project's note
returns without its old link. The [recovery guide](../../../docs/topic-admission-backup.md#restore-a-contact-or-project-note)
lists the commands and the limits of Git alone.

The [scheduled backup trial](../../../tests/page-backup/subjects.trial.ts)
captured a rename, a transfer and a deletion with the interrupted
edit, a phone receipt, two drafts and the author's session. With
the original repository and database out of reach, the copy matched
the SQL inventory and retained versions. The original approval still
named the first owner. Its Git snapshot had no live link. The current
SQL link named the survivor. Repeating the operation returned the
version 5 receipt. Another save produced version 6 on that same
contact. A later organization joined on the copy.

After reversal, a new SQL edit removed the link. A second isolated
restore retained version 7 and the frozen history. Cancelling a first
addition also produced a restorable set with no new member.

A checksum alone could accept a merge that kept an always-unbound
topic as the other contact's page. The [history check](../../../scripts/subject-links.ts)
now rejects that claim by ID or slug. A contact's ordinary SQL page
may still join after the merge. A restored database with a reused
contact ID or disabled guard failed before either location changed.
Removing the phone receipt table now stops capture before publication.


The combined tree passed TypeScript on isolated PostgreSQL 18
fixtures. The 108 matched backup tests ran immediately before the
34 archive tests. The same archive tests also ran immediately
after the 237 installed topic writer tests. Other passes include
482 pure checks, 132 installed serving, 27 original topic writer,
110 dated writer, 37 mixed publisher, one mixed recovery and 21
topic memory tests. A separate run repeated the 38 linked reader
checks, 79 writer cases and 44 admission and subject backup cases,
again running archive after the writer and backup suites.

Older dated and matched sets keep their format and validation
rules. Do not run this intermediate version on an installation
with subject notes. The [integrated exercise](../lor-s1cj/item.md)
covers the public operator, application startup and dispatch.
No live timer ran in these tests.
