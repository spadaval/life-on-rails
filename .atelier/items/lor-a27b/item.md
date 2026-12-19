---
schema: atelier.item
schema_version: 3
id: lor-a27b
title: Publish a recoverable topic revision before acknowledging its database view
status: open
mission: lor-c4tz
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T19:46:31.035Z
---

## Goal

An operator can author existing topic pages through a local Git writer
and rebuild the database view after an interrupted save. No successful
edit depends on the continued existence of that view.

## Ready for review

- [ ] Add an opt-in rehearsal on an explicit local test database and a
      disposable Git checkout. Refuse application defaults, live database
      names, an implicit root and unsafe paths. Keep the default app and
      original archive behavior. Use fictional data only.
- [ ] Enroll the group in decisions.md. Pin the complete snapshot including
      IDs, sparse history, titles, exact bodies, six-digit timestamps and
      provenance. Use ordinary Markdown and a private ref. Prove another
      process cannot write enrolled rows or history around the guard.
      Keep unrelated writes, dirty files, HEAD and the exact index intact.
- [ ] Exercise real page replacements, append, find, dry run, no-op and UI
      amend through one writer. Preserve base checks, diff, warnings,
      version gaps and the previous Git commits. Retry the same operation
      ID and refuse changed input under that ID. Race two editors.
- [ ] In fresh processes interrupt before and after ref publication and
      after database commit. Prove the acknowledged edit and any published
      edit survive once, including a lost append reply. Check ref races,
      missing Git, malformed state and divergent rows. Never guess a winner.
- [ ] Rebuild from the published Git objects into a clean test copy. Compare
      all enrolled rows and versions including CRLF and Unicode. Switch
      back after a later edit. Check unrelated rows, old snapshot and single
      writer ownership. Run and document the isolated command and tests,
      typecheck and repository checks.

## Scope

Implement the writer, ownership boundary, recovery and reversal, including
a callable edit path for lor-r2pv. Keep changes to the existing page store
small. No production enablement, schema migration, service restart, branch
switch in the capture repo or new external publishing route.
