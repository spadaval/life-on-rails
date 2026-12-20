---
schema: atelier.item
schema_version: 3
id: lor-6a6z
title: Prove which remaining wiki and role records can be restored without changing authority
status: building
mission: lor-kpru
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A3bc6df58-65ef-4c44-b47f-57f3b616abc9
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T02:28:45.596Z
---

## Goal

A restored wiki needs its operational links and the right assistant role.
Show which pages can round-trip as authored text and which require a
separate decision before choosing another writer.

## Ready for review

- [ ] Exercise a fictional archive with ordinary notes, nested topics,
  subject pages linked to both kinds of operational record, digest and
  non-digest pages, inbox, unknown and generated slugs, days, weeks and a
  morning brief. Compare every current and historical field after restore.
  Refuse missing or wrong-table IDs, dual and duplicate bindings with no
  partial changes. Record semantic mismatch for a wrong-kind existing
  subject as a limitation. See the restoration contract in decisions.md.
- [ ] Prove role selection and membership through actual digest and task
  context readers on both sides. Include competing text in an ordinary
  note. No file can replace the approved role. Trace each of the four
  launchers to its inputs and verify their contract with isolated data.
  Use no real assistant, provider calls, delivery, credentials or account.
- [ ] Compare source against restored SQL. Pin the approved role bytes
  and digest membership, then demonstrate on a separate imported copy
  how an altered agent page affects both context readers. Explicitly
  refuse adoption, with every launcher stubbed. Include the server's
  channel handoff and workspace paths alongside all four runners.
- [ ] Distinguish append retries and pending captures from history. Check
  the real local phone Note path and the separate operational cases with
  fake requests. Demonstrate what an uncertain reply can do. State the
  recovery requirement before any ownership change.
- [ ] Record an actionable ownership matrix with links to sources,
  limitations, refusals and exact reproduction commands. Distinguish a
  page's authoring group, digest inclusion, subject binding, runner use
  and role authority. Do not silently classify an unknown slug as movable.

## Scope

Use existing archive, memory, capture and runner fixtures, new focused
tests and a separate companion document. No new activation path, change
of authority, personal examples or new behavior in production. Coordinate
dedicated socket databases and directories with the lead. Propose any
needed product fix separately.
