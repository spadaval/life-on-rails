---
schema: atelier.item
schema_version: 3
id: lor-gcos
title: Show a recovered journal note’s destination on its first read and reject stale writers
status: building
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T06:49:40.937Z
---

## Goal

When the first read finishes publishing a new day or week, the person
opening it should immediately see where to edit it. The same read must
reject damaged topic membership, and a writer that closed during selection
must refuse without attempting a stale write.

## Ready for review

- [ ] Interrupt creation of a day and a week after the Git ref changes.
  Check the first Notes and Review responses for content, relative path
  and the applicable edit command. Keep ordinary SQL destinations empty.
- [ ] After topic reversal, refuse an empty membership table. Keep healthy
  journal reads working and retain the latest SQL topic bytes.
- [ ] Close the registration during a create and an update. Return the
  ordinary unavailable result and verify that neither request was sent.
  Reopen a fresh handle and save normally.

## Scope

Address all three findings in the [serving review](../lor-jly1/reviews/1-vs35.md).
Use the installed coordinator and synthetic databases. Keep existing
ownership rules, on-disk formats, SQL guards and service configuration.
