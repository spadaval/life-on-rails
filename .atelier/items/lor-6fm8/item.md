---
schema: atelier.item
schema_version: 3
id: lor-6fm8
title: Recover two consecutive interrupted saves without accepting an acknowledged rollback
status: building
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

- [ ] Reproduce two failures on the same handle. Move the first ref without
  committing its SQL update. On a second save interrupt either after the
  publication record or after the ref. Cover two different notes and two
  consecutive edits to one note. Demonstrate the older SQL head before
  closing the writer.
- [ ] Reopen both publishers on disposable data. Verify exact working bytes,
  history, receipt identity and continued editing. Protect a new disk draft
  during recovery. A retry must never add a second copy of an edit.
- [ ] Refuse a ref rewind after acknowledgement, an unrelated projection or
  a record whose two candidates skip an intervening save. Check the file,
  ref and SQL after each refusal. Keep the current storage formats.

## Scope

Own the shared publisher's resumption and file comparison, focused
regressions and operator documentation. Use the existing installed test
fixtures. Leave scheduled capture and its offline validation with
[lor-uwx6](../lor-uwx6/item.md) and the combined production rehearsal with
[lor-b29s](../lor-b29s/item.md). Do not change a live installation.
