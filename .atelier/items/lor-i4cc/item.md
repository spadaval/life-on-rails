---
schema: atelier.item
schema_version: 3
id: lor-i4cc
title: Stop from a stale page stops the timer that page shows, not one started elsewhere
status: in_review
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- 81d6a462-6e6f-4393-981c-a6756bb36fae
ready: null
trivial: null
caused_by: null
created_at: 2026-12-12T07:05:57.854543080Z
---

## Goal

The web Stop button sends `timerFn({action: "stop"})` with no block id, and `stopRunningBlock` (`src/server/attribution/blocks.ts`) closes whatever block is open. If another device stopped the page's timer and started a new one, Stop on the stale page closes the new timer and says "Stopped. Time saved." Stop should act only on the timer the page shows.

## Done when

- [x] Stop carries the id of the block it shows; when a different block is running, nothing is stopped and the control says the timer already changed elsewhere.
- [x] A database test covers stopping a block that another stop and start replaced.

## Scope

`timerFn`, `stopRunningBlock` and `TimerControl`. The phone's `POST /device/timer` may take the same id.

## Report

Web Stop sends the displayed block ID. The server compares it under lock before closing anything. A mismatch leaves the replacement alone and refreshes the page with an explanation and no Undo. The phone API is unchanged.

All ten undo database tests passed, including the replacement case. TypeScript passed in the generated copy. The Today flow passed without browser errors (/tmp/i4cc-today/today.log). In two Chrome tabs against the test server, the second switched to Work and the first tried Stop. Both then showed Work running. Only the current Stop ended it.
