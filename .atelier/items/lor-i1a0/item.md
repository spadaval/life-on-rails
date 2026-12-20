---
schema: atelier.item
schema_version: 3
id: lor-i1a0
title: Commit one inbox append and its phone Note receipt together
status: open
mission: lor-7oif
labels: []
priority: medium
blocked_by: []
implementers: []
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
  new route through the real device gate, request validators and SQL.
  Demonstrate that an older router rejects the new endpoint without calling
  capture. Keep the former device capture contract intact.
- [ ] Document the exact check, save, refusal and receipt shapes. Include
  matching request digest examples with Unicode, newlines and embedded
  punctuation. Reject changed inputs, malformed IDs, a moved inbox, an
  unconfirmed instance and unsupported actions. Return no note text or
  sensitive errors.
- [ ] Prove with independent pools that simultaneous same-ID requests
  produce one append and one receipt. Drop a reply, restart, retrieve the
  original version after further edits and submit two identical Notes under
  distinct IDs. Compare the actual body, history, via and source_ref.
  Inject errors between writes and confirm neither side committed.
- [ ] Exercise a selected writer, a damaged guard and a SQL failure without
  bypassing ownership. Check legacy Task and Ask and the untouched older
  Note path. Demonstrate a missing receipt across an instance change cannot
  trigger an unconfirmed write.
- [ ] Apply the additive migration to fresh and previously populated
  disposable databases. Run typechecking, relevant server, device and
  existing capture tests. Document preserving receipts on rollback, page
  archive limits and receiving older backups before new writes.

## Scope

Own the [protocol and durable receipt](../../missions/lor-7oif/decisions.md#decisions).
Include the smallest database change that supports it, a guarded synthetic
fixture and the server contract. Keep the inbox SQL-owned. Leave launcher,
other channels, the Android app and other page writers alone.
