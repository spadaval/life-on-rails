---
schema: atelier.item
schema_version: 3
id: lor-a27b
title: Publish a recoverable topic revision before acknowledging its database view
status: building
mission: lor-c4tz
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A0920fa99-c64b-41ef-82c1-ca6072113245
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
- [ ] Enroll the group in decisions.md. Refuse extra eligible
      rows outside the fixture. Pin the complete snapshot including
      IDs, sparse history, titles, exact bodies, six-digit timestamps and
      provenance. Use ordinary Markdown and a private ref. Prove another
      process cannot write enrolled rows or history around the guard.
      Keep unrelated writes, dirty files, HEAD and the exact index intact.
- [ ] Exercise real page replacements, append, find, dry run, no-op and UI
      amend through one writer. Preserve base checks, diff, warnings,
      version gaps and the previous Git commits. Retry the same operation
      ID after an intervening edit and after rebuild. Refuse changed input
      under that ID. Race two editors. Use the tree and receipt contract
      in decisions.md. Prove an interrupted UI amend preserves both Git
      commits and the exact retained rows on rebuild.
- [ ] In fresh processes interrupt before and after ref publication and
      after database commit. Prove the acknowledged edit and any published
      edit survive once, including a lost append reply. Check ref races,
      missing Git, malformed state and divergent rows. Expose a freshness
      check for clients. Fail closed after an in-process projection error
      until reconciled.
- [ ] Rebuild from the published Git objects into an empty group. Test an empty
      database, unrelated rows and ID or slug conflicts. Compare
      all enrolled rows and versions including CRLF and Unicode. Switch
      back after a later edit. Check unrelated rows, old snapshot and single
      writer ownership. Run and document the isolated command and tests,
      typecheck and repository checks.

## Scope

Implement the writer, ownership boundary, recovery and reversal, including
a callable edit path for lor-r2pv. Keep changes to the existing page store
small. No production enablement, schema migration, service restart, branch
switch in the capture repo or new external publishing route.
