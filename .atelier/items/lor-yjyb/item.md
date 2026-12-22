---
schema: atelier.item
schema_version: 3
id: lor-yjyb
title: Restore the latest subject links with the text and reject a reused UUID
status: building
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

- [ ] Capture the scheduled command with active SQL 4 and matched
  format 3, including an initial cancellation and the complete ordered
  link history. Keep existing dated and both older matched sets
  readable. Inventory operational rows, phone receipts, protected trees,
  author sessions, drafts and both histories in one snapshot.
- [ ] Restore to a new empty database and absent vault with both sources
  unavailable. Exercise a merge at a pending ordinary save, replay and
  later admission. Verify the original origin, current mapping, all
  retained versions and SQL inventory before any rebind. Prove a later
  save on a relocated copy preserves the current link.
- [ ] Refuse pending admissions, missing transitions, inconsistent
  digests, impossible forks, wrong kind, table or incarnation, duplicate
  bindings, stale locale, nonempty destinations and damaged guards.
  Test a self-consistent stored checksum with bad semantic evidence.
  Capture refusal must neither complete an adoption nor rotate backups.
- [ ] Reverse the group on a copy. Change SQL text and links, then restore
  again with the sources denied. Verify later SQL survives and the
  archived map stays frozen. Refuse Git-only rebuild with a subject
  history. Run backup followed directly by archive on disposable
  fixtures and document commands and recovery limits.
- [ ] Compare the exact immutable approval and historical Git page
  through `subjectTextSnapshot`. Check restored current SQL links
  separately before any rebind. Include a rename, a transfer and a
  detached page whose former subject no longer exists.

## Scope

Preserve the existing distinct guarantees for active and reversed
writers. Do not invent a current subject by matching labels, provision
operational rows from Git or change the live timer.
