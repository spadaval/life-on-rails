---
schema: atelier.item
schema_version: 3
id: lor-qo0o
title: Reconstruct supported intervals across gaps and mixed activity without touching protected time
status: building
mission: lor-c0o2
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3A0cba84b1-81b5-40c6-a6c0-1be99c880ba7%3Adelegate-task%3A4e8b2e5d-08da-4769-9060-84aa5b1ec912
ready: null
trivial: null
caused_by: null
created_at: 2026-12-12T18:47:33.038742745Z
---

## Goal

A night with phone use, a mixed place block and a gap evidenced only by the owner’s T3 messages can produce an honest account of project time. The same night can run again after delayed uploads without duplicate minutes or lost corrections.

## Done when

- [ ] A test-database run through the agent interface reconstructs a supported subinterval of a mixed block and a supported missing interval. The day read shows source, reason and precise bounds. Unknown stretches stay uncounted.
- [ ] The nightly workflow processes delayed evidence over the seven completed local days immediately before today (include day seven, exclude day eight from routine scans), gives human messages a 15-minute maximum gap, excludes autonomous work as proof and gives up on insufficient evidence. An unchanged repeat run leaves totals stable. Changed evidence revises or withdraws only untouched inference-owned commitments. Test partial reassignment, withdrawal and the same replay after owner correction.
- [ ] New or changed evidence queues affected local dates regardless of age. Test an upload for day eight, including an extension to an existing observation. Bounded jobs eventually process older pending days without manual replay or lost work across failure.
- [ ] Database tests prove no overlapping actual seconds, no writes over owner edits, exclusions, commitments outside reconstruction, ongoing or paused timers, and safe handling of stale input, midnight, DST, late fill and conflicting evidence. Existing time and undo tests pass.

## Scope

Own the durable exclusion record and enforce it across sync and repeat inference. Document inferred interval precedence, who can revise it and the commitment path in AGENTS.md and the product spec. Time writes, fill, evidence provenance, CLI, API, nightly instructions and docs. Keep attribution in the existing agent role. Do not import raw conversations, run a new collector or modify live records. Document how to activate the updated nightly instructions alongside the release.
