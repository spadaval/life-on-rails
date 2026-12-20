---
schema: atelier.item
schema_version: 3
id: lor-jryt
title: Read a topic edit and a dated save under the same transaction
status: building
mission: lor-kpru
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Aff695778-2d63-48e3-b054-b184e403f698
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T02:28:39.876Z
---

## Goal

A mixed query sees both latest Git saves on one transaction. A single
topic query can still work while a journal is disconnected, and vice versa.

## Ready for review

- [ ] Add an explicit disposable coordinator for the existing topic and
  dated publishers. Verify the same database and server, repository and
  guard identities, disjoint membership and the pool binding. Reject
  unrelated databases, duplicate publishers, overlapping membership,
  unmarked repositories and missing or altered guards before a mixed read.
- [ ] Reuse reconciliation under both transaction locks in a stable order.
  Run the mixed callback on that transaction, with neither group's write
  override. After a failure, readers get no partial result. Prove that a
  concurrent save cannot pass mid-read and that locks release on error.
- [ ] Route reads and mutations for each group through one registration.
  Keep single-group operations isolated. Route a first day or week create
  to the dated writer. New topics stay on SQL. Refuse a stale writer.
- [ ] Exercise two pending publications, each alone and both together,
  an interruption between repairs, recovery by a new process, a repeated
  request after a lost reply and a mismatch in either chain. Verify the
  latest projection, file, receipts, exact history and count of updates.
- [ ] Implement the selection contract in decisions.md. Test exact slug
  forwarding, mixed prefix listings, the duplicate-topic create refusal
  and new-topic SQL path. Take both locks before touching either table.
  Verify all topic triggers and clear each write permission immediately.
  Fail the second repair and verify with independent SQL that neither
  projection advanced before a fallback or another read.
- [ ] Keep the dated, topic, archive and serving tests green. Document
  lifecycle, caller responsibilities, lock order and limits.

## Scope

Shared publisher, memory registration, new trial entry point and focused
tests. Use local socket databases with explicit test names, real
disposable repositories and synthetic records. Keep the single-writer
contracts and production boot intact. Never relax the topic safeguards.
Coordinate fixture and documentation paths with lor-6a6z.
