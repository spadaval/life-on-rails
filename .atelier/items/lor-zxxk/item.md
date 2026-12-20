---
schema: atelier.item
schema_version: 3
id: lor-zxxk
title: Adopt a frozen topic history beside an active journal and reverse the latest edits
status: open
mission: lor-pki9
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T04:35:37.752Z
---

## Goal

An operator can inspect, adopt, edit and return existing topics to SQL
without changing the installed journal. Demonstrate a complete save and
reopen from the operator interface before handing it to the other items.

## Ready for review

- [ ] Implement the [installation contract](../../missions/lor-pki9/decisions.md#decisions)
  on an isolated local database with an active dated installation. Show
  inspect, explicit pinned activation, status, reconcile, update, sessions,
  reviewed file import, reversal and reopen. Keep the trial isolated.
  Demonstrate that a non-test database name is accepted by the production
  validator without relaxing the test harness or using personal data.
- [ ] Accept absent or identical files, including a nested topic. Refuse changed
  inventory or pins, unsafe paths, symlinks, hard links, tracked or
  unprotected files, overlapping prefixes, unrelated controls and a changed
  marker or ref. Verify journal identity and preserve the worktree, index,
  other refs and saved drafts through success and refusal.
- [ ] Protect membership, text, version and provenance through complete trigger
  and function checks. Reject old SQL writes and a stale writer. Verify
  a title change, CRLF, Unicode, sparse versions, microseconds and both a
  head and historical body above 128 KiB. New topics remain writable in SQL.
- [ ] Interrupt enrollment, file installation and later saves around marker,
  ref, files, projection, commit and reply. Reopen in a fresh process,
  reconcile idempotently or prove a documented safe recovery when the first
  SQL installation rolled back. Exercise matching and mismatched operation
  IDs and a raced disk save. Preserve all bytes and recovery copies.
- [ ] Refuse reversal with unresolved drafts or sessions. Reverse only topics,
  edit them in SQL, keep old handles refused and save in the journal.
  Publish a typed operator API and commands for the next items. Verify
  the ordinary journal and trial suites still pass.

## Scope

Own the common publisher, installed topic adapter, controls and low-level
operator commands, tests and reference. Reuse the dated implementation
where safe. Preserve its persisted format. Provide explicit hooks for
the serving coordinator, file review and backup, including pending ref
recovery. Leave application registration, scheduled backup and user-facing
file commands to the dependent items.
