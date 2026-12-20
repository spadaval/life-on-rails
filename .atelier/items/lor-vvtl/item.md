---
schema: atelier.item
schema_version: 3
id: lor-vvtl
title: Explain when a damaged page guard blocks an unrelated save and verify recovery on a copy
status: building
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Aa9bfc061-78ab-453e-869d-49d0f360eca1
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T06:45:55.444Z
---

## Goal

If a damaged restore leaves a guard trigger but drops its control or member
table, a save to an unrelated SQL note can fail with PostgreSQL `42P01`.
The reader can still display that note. Give the author a clear refusal
that preserves their latest edit, and let the operator verify a repair on
a copy before replacing anything.

## Ready for review

- [ ] Reproduce both missing tables independently for each installed group
  with its guard still present. Distinguish them from a missing setting
  or disconnected file path, which should leave healthy saves working.
- [ ] Preserve the mounted draft and return a useful error without exposing
  SQL or paths. Never claim the save succeeded. Verify unchanged history
  and keep unexpected application errors distinguishable.
- [ ] Recover the damaged fixture from a complete backup in a new location,
  verify ownership and receipts, and save the retained text exactly once.
  Demonstrate this with the ordinary page and a healthy writer.

## Scope

Cover application refusal and the recovery exercise. Reuse the installation
diagnosis in [lor-jly1](../lor-jly1/item.md) and recovery commands in
[lor-uwx6](../lor-uwx6/item.md). Do not suppress or remove a guard to allow
writes. Never infer missing ownership from visible files or settings.
