---
schema: atelier.item
schema_version: 3
id: lor-6fm8
title: Recover two consecutive interrupted saves without accepting an acknowledged rollback
status: in_review
mission: null
labels: []
priority: high
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T06:45:54.997Z
---

## Goal

A second interrupted save can leave two edits in Git while SQL still shows
the original page. The next reader must recover both edits and recognize
both receipts without mistaking the lag for a rollback. This affects the
journal on its own as well as a topic installation.

## Ready for review

- [x] Reproduce two failures on the same handle. Move the first ref without
  committing its SQL update. On a second save interrupt either after the
  publication record or after the ref. Cover two different notes and two
  consecutive edits to one note. Demonstrate the older SQL head before
  closing the writer.
- [x] Reopen both publishers on disposable data. Verify exact working bytes,
  history, receipt identity and continued editing. Protect a new disk draft
  during recovery. A retry must never add a second copy of an edit.
- [x] Refuse a ref rewind after acknowledgement, an unrelated projection or
  a record whose two candidates skip an intervening save. Check the file,
  ref and SQL after each refusal. Keep the current storage formats.

## Scope

Own the shared publisher's resumption and file comparison, focused
regressions and operator documentation. Use the existing installed test
fixtures. Leave scheduled capture and its offline validation with
[lor-uwx6](../lor-uwx6/item.md) and the combined production rehearsal with
[lor-b29s](../lor-b29s/item.md). Do not change a live installation.

## Report

In eight reproductions, the SQL transaction repairing the first save
rolled back when the second save stopped. The next reader either refused
a valid child or used the older SQL body to check a newer file.
`96d06233` verifies consecutive candidates and uses the newest Git
parent to complete files, then reconciles SQL from its own verified
ancestor. A retry returns the version from the original receipt. Neither
the marker nor the SQL or file formats changed.

The interruption tests cover one or two notes in each group. Six further
cases restored an old ref and marker over newer files, including repeated
text and a failure between the digest and revision writes. All six now
refuse without changing the observed file, marker, control file or SQL
snapshot. The two original rewind checks also refuse nonadjacent heads,
a projection outside the candidate chain and a rewind after acknowledgement.

The dated rebuild covers a fresh file tree and four interrupted steps.
A missing or changed file can require a decision before SQL ownership
exists. In `5a708a15` the operator can [finish that inspected conflict](../../../docs/dated-writer.md#resolving-a-conflict-while-rebuilding-a-copy)
on the copy. A stale fingerprint, wrong baseline, incomplete confirmation
or occupied database refuses. The tests recover both receipts and
displaced text without bypassing the guards.

The final serial run passed 717 checks on disposable data. It included
110 dated, 78 installed topic, 37 mixed, one matched recovery, 27 trial
topic, 21 memory and 443 ordinary checks. TypeScript and diff checks
passed. Exceptions simulate consecutive failures. The dated rebuild
tests also kill real disposable worker processes. This exercise did not
start a production service or change a live installation.
