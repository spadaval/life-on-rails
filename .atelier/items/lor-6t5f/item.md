---
schema: atelier.item
schema_version: 3
id: lor-6t5f
title: Verify a subject and protect its note before publishing the first editable file
status: building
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

- [ ] Add typed inspection, reservation, status, cancel, exact replay and
  resume on the same publisher. Check both original and prior admitted
  installations, including cancellations. Reuse the command safety,
  directory and interruption rules. Pin the original subject and exact
  text review. Refuse wrong table, kind, incarnation, stale label at
  reservation, duplicate target, mixed purpose, digest and reserved pages.
  A later label change alone must succeed.
- [ ] Publish one marked child, preserving every earlier page, version,
  session, receipt, guard, pin and journal byte. Make the online and
  offline ancestry checks share the exact delta. Prove that the Git
  projection has no live binding and that writing, replaying, importing,
  reconciling or reversing text cannot change a SQL binding. Keep later
  unbound admissions working and replay earlier results exactly.
- [ ] Publish and test a shared validator for SQL 4, the singleton admission
  row, control digest, disk 2 and the ordered link transitions in the
  decisions. Derive subjects independently of names. Require both the
  validated SQL map and real current subject rows before comparing
  normalized text. Verify constraints, guard installation and recovery.
  Refuse Git-only subject rebuild before writing.
- [ ] Drain writers. Test a competing text save, contact change, project
  delete and pending file recovery. Kill the operator across reservation,
  marker, ref, file and projection boundaries. Preserve cancellation
  and prior-result semantics. Leave no unguarded membership and never
  promote a stale SQL or Git copy.
- [ ] Keep explicit subject admission test-only. Refuse incomplete format 4
  support in ordinary serving, helper, worker, backup and direct operational
  readers and writers, including mixed and cached paths. Identify the
  temporary checks and publish validated APIs and fixtures for each
  dependent item. Test earlier controls, matched sets and journal behavior.
- [ ] Share `subjectTextSnapshot` across marked admission, online and
  offline verification, ordinary projection and recovery. Compare the
  full linked approval, the Git page with null bindings and the live
  SQL page with a verified current link. Refuse a wrong link even when
  every other field matches. Prove mutations leave each original input
  intact.
- [ ] Supply the transaction and pool identity check, subject lookup
  and omission scope. Gate subject-bearing creates even outside nested
  slugs. Keep temporary refusals at the outer entity, deletion, worker
  and card entry points until their owning items replace them.

## Scope

Use the installed mechanism. Do not change live entity operations,
task selection, sync, login, worker prompts or capture. Define the
narrow internal transition interface with its caller before enabling
it. No intermediate application may use this format for real data.
