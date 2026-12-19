---
schema: atelier.item
schema_version: 3
id: lor-r2pv
title: Exercise topic editing and existing readers through a writer change and reversal
status: open
mission: lor-c4tz
labels: []
priority: medium
blocked_by:
- lor-a27b
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T19:46:31.483Z
---

## Goal

The existing readers present the same authored page and citations before,
during and after the rehearsal. An editor cannot silently write to the
wrong copy or lose the text of a refused edit.

## Ready for review

- [ ] Drive the existing page API and CLI, editor and history handlers,
      local and global search, changes and recent context against the
      isolated writer from lor-a27b. Use an authored page with sparse
      versions and links both to and from a page outside the group.
      Compare body, title, version, attribution, link targets, history,
      diff, search hit, change and context before and after an edit,
      restart, rebuild and reversal. Distinguish legitimately changed
      fields. Verify the selected page cannot activate in the digest.
- [ ] Exercise a real UI save and an agent replacement, conflict from
      the stale base, append with a stable ID, find, revert and take-back.
      Verify that an unsupported operation refuses before publication.
      Show the editor keeps the exact draft on a failed write and gives
      a way to reread after a conflict. No automatic retry of a lost append.
- [ ] Test a disconnected writer and an older unconfigured client, plus
      ongoing writes to an unrelated page. No enrolled edit can bypass
      Git. Keep generated pages, guidance, capture, seed and operational
      records working without enrollment.
- [ ] Use the repository's browser checks for actual editor behavior on
      synthetic data. Keep test database and network guards in place.
      Run affected suites, typecheck and repository checks. Document
      how to repeat the rehearsal, what needs comparison at a real switch,
      remaining client gaps and the recovery and rollback procedure.

## Scope

Use the ordinary read and save paths, with explicit test-only wiring.
No live registration or settings. Do not replace the editor, change
routing for other groups, or start any background delivery.
