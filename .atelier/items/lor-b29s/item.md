---
schema: atelier.item
schema_version: 3
id: lor-b29s
title: Prove the shipped Notes editor and scheduled recovery against one two-group installation
status: building
mission: lor-pki9
labels: []
priority: medium
blocked_by:
- lor-jly1
- lor-uwx6
- lor-6h1r
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T04:35:51.775Z
---

## Goal

An ordinary owner can complete one topic edit, survive a second failed
save, and recover the two histories from the same release.

## Ready for review

- [ ] Use the normal production build on an isolated service with jobs off,
  an ordinary owner and one synthetic checkout. Start with a populated
  journal, verify a pre-adoption backup restores, adopt topics via the
  documented commands and restart. Record the release and exact recipe.
- [ ] Open a topic and a dated note in the browser. Verify the destinations,
  publish one disk edit and confirm the new head in Notes, API and CLI.
  Keep another disk draft during a conflicting web save. Exercise lost
  reply and same-ID retry, undo and continued typing. Count actual versions.
- [ ] Disconnect each group and then both. Wait for the route and editor
  head reads to settle after focus. Check the same editor and unsaved
  bytes, omission of stale connections, history and graph, safe navigation,
  unaffected saves and recovery. Repeat cold with missing settings.
- [ ] Run the scheduled command and restore to empty destinations with the
  originals inaccessible. Reopen, retry a receipt, reverse topics, reject
  a stale writer, then save in both groups. Preserve the latest SQL edit
  on a second restore. Check the journal draft, session, guards, helper,
  unrelated rows, index and ordinary dated-only service.
- [ ] Record counts, the regression commands from the mission, failures and
  limits. Distinguish browser, operator, integration and simulated checks.
  Leave a tested recovery and rollback procedure before operator adoption.
- [ ] Use a single checkout. Disconnect one marker at a time and then
  both as specified in [decisions](../../missions/lor-pki9/decisions.md#installation-and-serving-boundaries).
  Confirm the full eligible set and refuse a subset. Exercise file
  recovery after a racing save. Restore Git exclusion, verify the
  relocated inactive control and use one off-mode settings file for
  serving and scheduled recovery after reversal.

## Scope

Own the integrated synthetic harness, evidence summary and release
runbook. Keep fixtures and credentials outside tracked files. Use boat
for the production build. Keep normal serving and scheduled command paths
intact. A product defect must be fixed and tested before claiming success.
