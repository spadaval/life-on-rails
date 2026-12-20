---
schema: atelier.item
schema_version: 3
id: lor-u1zs
title: Verify both histories through ordinary readers, outages and topic reversal
status: building
mission: lor-kpru
labels: []
priority: medium
blocked_by:
- lor-jryt
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A226d577f-b526-4212-8387-91077043d4be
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
- [ ] After startup, leave both groups ahead of SQL, in either publication
  order. Verify the lag with raw SQL. The first gated call must be
  getNotes. Assert both new heads in the same response, without preflight
  repairing either. Implement the exact Notes outage matrix in decisions.md.
  Keep dirty topic and dated editors through focus refresh and a refused
  save. Assert CodeMirror bytes, no stale remount and exactly one edit in
  history after recovery. Test both repositories independently and together.
- [ ] Quiesce fixture writers, capture SQL and both private refs, dated
  files, a saved draft, markers and receipts. Verify checksums before a
  clean isolated restore without the sources. Compare all enrolled heads,
  history and provenance, test missing pieces and prove a further write.
- [ ] Reverse only topics after a later edit, verify history exactly and
  try a stale writer. Confirm ordinary topic writes and journal saves
  still work. Check both repositories for collateral changes.
- [ ] On the restore, retry one identified save per group. Verify the
  original receipts and no added versions. Compare draft bytes and session
  before and after topic reversal. Test direct SQL refusal for a date,
  stale topic handles, coordinator detach, dated-only re-registration and
  edits to the ordinary topic and a different date.
- [ ] Document counts, observed client behavior, exact repeat instructions,
  data boundaries, refusals and remaining adoption blockers. Include the
  distinction between this matched trial and the production dated backup.

## Scope

Build on lor-jryt. Use synthetic, isolated Linux fixtures only. Existing
test helpers may be shared. Keep trial setup and registration out of normal
boot. No changes to an installed service, membership policy, active
assistance, regular backup scope or live configuration.
