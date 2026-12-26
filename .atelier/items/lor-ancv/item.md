---
schema: atelier.item
schema_version: 3
id: lor-ancv
title: 'Live cutover (Phase 3): install unified Android app and 3-surface launcher on Sumeet''s Fold'
status: dropped
mission: lor-5soc
labels:
- reset
- needs-human
priority: high
blocked_by:
- lor-b16x
- lor-kd3j
- lor-60nm
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:10:54.009721332Z
---

## Goal

Install the final unified Android app and 3-surface launcher build on Sumeet's real Fold after Phase 3b (`lor-0mxp`, `lor-b16x`, `lor-kd3j`) merges and Sumeet approves.

## Done when

- [ ] Sumeet approves and installs the unified Phase 3b APK on his Fold.
- [ ] Sumeet confirms unified Settings/Pairing, default LoR left panel, native quick capture, swipe-down shade, and Live Update Approve/Deny actions work on his Fold.

## Scope

In: Real Fold APK install and owner walkthrough.
Out: Code changes (covered by `lor-0mxp`, `lor-b16x`, `lor-kd3j`).

## Report

Dropped: The app and launcher are on the Fold (installed 2026-12-10, updated 2026-12-12 and 2026-12-18). lor-fbn7 asks for the same walkthrough on the newer build, and now holds the two checks only this item had: the swipe-down shade and the Live Update's actions.
