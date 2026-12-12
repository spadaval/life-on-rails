---
schema: atelier.item
schema_version: 3
id: lor-qo0o
title: Reconstruct supported intervals across gaps and mixed activity without touching protected time
status: open
mission: lor-c0o2
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-12T18:47:33.038742745Z
---

## Goal

A night with phone use, a mixed place block and a gap evidenced only by the owner’s T3 messages can produce an honest account of project time. The same night can run again after delayed uploads without duplicate minutes or lost corrections.

## Done when

- [ ] A test-database run through the agent interface reconstructs a supported subinterval of a mixed block and a supported missing interval. The day read shows source, reason and precise bounds. Unknown stretches stay uncounted.
- [ ] The nightly workflow processes delayed evidence over recent local days, gives human messages a 15-minute maximum gap, excludes autonomous work as proof and gives up on insufficient evidence. A repeat run leaves totals stable.
- [ ] Database tests prove no overlapping actual seconds, no writes over owner edits, commitments, ongoing or paused timers, and safe handling of stale input, midnight, DST, late fill and conflicting evidence. Existing time and undo tests pass.

## Scope

Time writes, fill, evidence provenance, CLI, API, nightly instructions and docs. Keep attribution in the existing agent role. Do not import raw conversations, run a new collector or modify live records. Document how to activate the updated nightly instructions alongside the release.
