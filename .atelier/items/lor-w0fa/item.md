---
schema: atelier.item
schema_version: 3
id: lor-w0fa
title: Keep both notes when two contacts merge and preserve the page when a project disappears
status: building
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

- [ ] Compare operations with an ordinary SQL control, including direct
  rename, alias, sync rename, pinned name and cross-kind refusal. Cover
  both source-only transfer and two-page detachment with source, target,
  both or neither enrolled. Confirm waiting tasks, links, observation,
  aliases and existing retained subject. Keep names out of identity checks.
- [ ] Verify both history-bearing archive and history-free delete through
  the normal project command. Preserve existing refusals and SQL effects.
  A detached page remains an editable member with no binding. No page
  edit time or version changes because of an operational transition.
- [ ] Require the shared evidence under lock on one transaction and
  connection. Append exactly one checked link transition when an enrolled
  binding actually changes. Reject a forged reassignment, unrelated
  simultaneous text or digest change, missing metadata, stale origin or
  unexpected subject. Check rollback at each SQL write. Leave no writer
  exemption on the transaction or pool.
- [ ] Race a move with a page save, prepared Git publication, claim,
  admission and retry. Recover text using the current link without
  moving either ref for a pure merge. Test a saturated pool and earlier
  control formats. Prove an unrelated task, journal and phone Note still
  work under an isolated failure.
- [ ] Test the shared SQL check with explicit pool identity, a hidden
  PostgreSQL 18 socket setting, no marker, wrong origin, missing member
  and either type of pending admission. Prove failure leaves links,
  observation and subjects intact without foreign-key fallback.
  Compare the post-merge page through `subjectTextSnapshot`. Keep
  unrelated unenrolled merges available without Git.
- [ ] Own the outer entity write transactions and their `viewOf` and
  `detached_page` results. Use the shared omission scope before taking
  row locks. Test no stale slug, second pool checkout, inverted lock
  order or duplicate observation. Publish the write fixtures and the
  verified projection interface before the reader work begins.

## Scope

Keep subject records and link operations in SQL. Do not change contact
matching, deletion rules or task selection. Supply fixtures for the
reader and backup exercises. Leave product admission disabled.
