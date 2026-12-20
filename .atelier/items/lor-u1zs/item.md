---
schema: atelier.item
schema_version: 3
id: lor-u1zs
title: Verify both histories through ordinary readers, outages and topic reversal
status: open
mission: lor-kpru
labels: []
priority: medium
blocked_by:
- lor-jryt
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T02:28:45.043Z
---

## Goal

Show an operator exactly which callers work with two groups, how the
histories survive a clean restore and how a topic can safely return to LoR.

## Ready for review

- [ ] Run a reproducible, guarded local rehearsal with one disposable
  topic group and an active dated installation. Include mixed links,
  history spanning a title change and non-contiguous versions, microsecond
  provenance, CRLF, Unicode and head and historical bodies over 128 KiB.
- [ ] Exercise actual Notes data, page, search, history, backlink, graph,
  changes and context paths, API and CLI. Prove first date creation and
  existing-topic saves. Check loss of either store. No fallback may expose
  a stale row. Verify ordinary and scoped edits and a mounted dated draft.
  Include one operator-repeatable UI exercise.
- [ ] Quiesce fixture writers, capture SQL and both private refs, dated
  files, a saved draft, markers and receipts. Verify checksums before a
  clean isolated restore without the sources. Compare all enrolled heads,
  history and provenance, test missing pieces and prove a further write.
- [ ] Reverse only topics after a later edit, verify history exactly and
  try a stale writer. Confirm ordinary topic writes and journal saves
  still work. Check both repositories for collateral changes.
- [ ] Document counts, observed client behavior, exact repeat instructions,
  data boundaries, refusals and remaining adoption blockers. Include the
  distinction between this matched trial and the production dated backup.

## Scope

Build on lor-jryt. Use synthetic, isolated Linux fixtures only. Existing
test helpers may be shared. Keep trial setup and registration out of normal
boot. No changes to an installed service, membership policy, active
assistance, regular backup scope or live configuration.
