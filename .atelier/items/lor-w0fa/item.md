---
schema: atelier.item
schema_version: 3
id: lor-w0fa
title: Keep both notes when two contacts merge and preserve the page when a project disappears
status: in_review
mission: lor-lg93
labels: []
priority: medium
blocked_by:
- lor-6t5f
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T12:30:45.284Z
---

## Goal

Use the actual merge and delete paths with the
[guarded link transaction](../../missions/lor-lg93/decisions.md#verify-each-link-change-in-the-operational-transaction).
Give the owner the same result with or without an enrolled page.

## Ready for review

- [x] Compare operations with an ordinary SQL control, including direct
  rename, alias, sync rename, pinned name and cross-kind refusal. Cover
  both source-only transfer and two-page detachment with source, target,
  both or neither enrolled. Confirm waiting tasks, links, observation,
  aliases and existing retained subject. Keep names out of identity checks.
- [x] Verify both history-bearing archive and history-free delete through
  the normal project command. Preserve existing refusals and SQL effects.
  A detached page remains an editable member with no binding. No page
  edit time or version changes because of an operational transition.
- [x] Require the shared evidence under lock on one transaction and
  connection. Append exactly one checked link transition when an enrolled
  binding actually changes. Reject a forged reassignment, unrelated
  simultaneous text or digest change, missing metadata, stale origin or
  unexpected subject. Check rollback at each SQL write. Leave no writer
  exemption on the transaction or pool.
- [x] Race a move with a page save, prepared Git publication, claim,
  admission and retry. Recover text using the current link without
  moving either ref for a pure merge. Test a saturated pool and earlier
  control formats. Prove an unrelated task, journal and phone Note still
  work under an isolated failure.
- [x] Test the shared SQL check with explicit pool identity, a hidden
  PostgreSQL 18 socket setting, no marker, wrong origin, missing member
  and either type of pending admission. Prove failure leaves links,
  observation and subjects intact without foreign-key fallback.
  Compare the post-merge page through `subjectTextSnapshot`. Keep
  unrelated unenrolled merges available without Git.
- [x] Own the outer entity write transactions and their `viewOf` and
  `detached_page` results. Use the shared omission scope before taking
  row locks. Test no stale slug, second pool checkout, inverted lock
  order or duplicate observation. Publish the write fixtures and the
  verified projection interface before the reader work begins.

## Scope

Keep subject records and link operations in SQL. Do not change contact
matching, deletion rules or task selection. Supply fixtures for the
reader and backup exercises. Leave product admission disabled.

## Report

Merging two contacts now keeps both notes. If the retained contact has
no note, it receives the source page. Otherwise the second page keeps
its slug and history and loses its attachment. Removing a project with
time or commitments archives it. Physical deletion leaves its note
editable and unattached. See [the operation table](../../../docs/subject-notes.md#what-happens-to-a-note-during-a-merge).

The [link operation](../../../src/server/memory/subjectControl.ts) checks
the actual subject and publisher inventory on the caller's transaction.
It takes the topic lock before the subject and page rows. Only a change
to an enrolled binding records a transition. Only that statement gets
the writer setting. A contact merge records the original reference even
when its reply must omit an unavailable note.

[The operation tests](../../../tests/installed-topic-writer/subject-writes.test.ts)
caught two ways to change more than intended. A lost binding made an
enrolled contact or project appear to have no page. The recorded
subject now prevents deletion in that state. A trigger could also
change an edit timestamp after PostgreSQL prepared the returned row.
The transaction reads the stored row again and checks the retained
page and the new control before proceeding.

A competing merge waited for a real save to release its advisory lock.
A retry saw the original receipt, one observation and the new binding.
Three interrupted saves kept their publication state through the merge
and resumed using the new contact. Separate tests failed individual
SQL statements and confirmed rollback on a single-connection pool.
The [shared fixtures](../../../tests/installed-topic-writer/subject-fixture.ts)
and [read-only projection check](../../../scripts/page-writer-core.ts)
are available to the reader and recovery items.

TypeScript passed. These checks used fictional
data and disposable PostgreSQL 18 clusters with no external network.

| Checks | Passed |
| --- | ---: |
| Pure | 482 |
| Ordinary database operations | 329 |
| Installed serving | 93 |
| Installed topic writer, including 43 operation cases and 34 subject checks | 235 |
| Original topic writer | 27 |
| Dated writer | 110 |
| Mixed publishers and mixed recovery | 37 and 1 |
| Topic memory | 21 |
| Matched backup | 87 |
| Archive immediately after installed writer and after backup | 34 each time |

Only test installations can add subject notes. The command tests use
the normal contact and project functions. The application, helper,
workers and scheduled backup still refuse this intermediate format.
The phone, task and journal outage case used SQL 3. Extend it to SQL 4
in [the reader item](../lor-zhbr/item.md). Matched recovery and the
compiled rehearsal are still pending. No live installation changed.
