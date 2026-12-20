---
schema: atelier.item
schema_version: 3
id: lor-i1a0
title: Commit one inbox append and its phone Note receipt together
status: building
mission: lor-7oif
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A273dfb6e-0fed-4c84-9bfd-f97b1cc6f9d0
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T09:19:18.182Z
---

## Goal

An authenticated client can check or submit one Note by ID. The
ordinary inbox append and its receipt either both commit or neither
does. An exact retry can find the first result after a lost reply, a
restart or a later edit.

## Ready for review

- [ ] Pin the old duplicate with the remaining-wiki fixture. Exercise the
  real device gate, request validators and SQL. Prove that unknown routes,
  actions and wrong methods cannot invoke capture. Keep the former capture
  contract intact.
- [ ] Publish the exact check, save, refusal and receipt shapes. Include
  common digest vectors with Unicode, newlines and punctuation. Reject
  malformed or changed requests. Verify no-store and fixed safe errors,
  including malformed JSON and SQL failures.
- [ ] Prove with independent pools that simultaneous same-ID requests
  produce one append and one receipt. Drop a reply, restart, retrieve the
  original version after further edits and submit two identical Notes under
  distinct IDs. Compare the actual body, history, via and source_ref.
  Inject errors between writes and confirm neither side committed.
- [ ] After changing instance_id, check and resubmit an accepted request
  using the old instance. Return the original receipt. Reject a missing
  receipt with a stale instance or changed inbox. Verify writer selection,
  damaged guards and SQL rollback. Keep Task, HTTP Ask and the older Note
  path working.
- [ ] Apply the additive migration to fresh and previously populated
  disposable databases. Run typechecking, relevant server, device and
  existing capture tests. Document preserving receipts on rollback, page
  archive limits and receiving older backups before new writes.

## Scope

Own the [protocol and durable receipt](../../missions/lor-7oif/decisions.md#decisions).
Include the smallest database change that supports it, a guarded synthetic
fixture and the server contract. Keep the inbox SQL-owned. Leave launcher,
other channels, the Android app and other page writers alone.
