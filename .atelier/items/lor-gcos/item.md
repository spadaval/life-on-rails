---
schema: atelier.item
schema_version: 3
id: lor-gcos
title: Show a recovered journal note’s destination on its first read and reject stale writers
status: in_review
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

- [x] Interrupt creation of a day and a week after the Git ref changes.
  Check the first Notes and Review responses for content, relative path
  and the applicable edit command. Keep ordinary SQL destinations empty.
- [x] After topic reversal, refuse an empty membership table. Keep healthy
  journal reads working and retain the latest SQL topic bytes.
- [x] Close the registration during a create and an update. Return the
  ordinary unavailable result and verify that neither request was sent.
  Reopen a fresh handle and save normally.

## Scope

Address all three findings in the [serving review](../lor-jly1/reviews/1-vs35.md).
Use the installed coordinator and synthetic databases. Keep existing
ownership rules, on-disk formats, SQL guards and service configuration.

## Report

A reader now uses the member list returned by reconciliation. On the
first read after an interrupted create, Notes shows the new day's
relative path and review command, and Review shows the new week's path.
Ordinary SQL notes still have neither. The coordinator rejects an empty
installed topic inventory after reversal, refuses a closed registration
before dispatch and closes a publisher that connected too late.

The first five new cases reproduced the three findings on the previous
code. All six focused cases passed with the fix in `5cf5d652`, including
fresh saves after refusing a stale handle and cleanup during connection.
The serial run passed 573 tests on disposable databases and synthetic
files. It covered 37 serving checks, 37 mixed publisher checks, one
matched recovery, 21 memory checks, 34 archive checks and 443 ordinary
tests. TypeScript and whitespace checks passed. The combined production
browser exercise belongs to [lor-b29s](../lor-b29s/item.md).

No live data, settings or SQL guards changed. If an installation loses
a table while its trigger remains, unrelated writes can still fail.
[lor-vvtl](../lor-vvtl/item.md) tracks that separate recovery question.
