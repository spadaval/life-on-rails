---
schema: atelier.item
schema_version: 3
id: lor-1jxb
title: Explain reconstructed sessions in Time and let the owner correct and undo a label
status: building
mission: lor-c0o2
labels: []
priority: medium
blocked_by:
- lor-qo0o
implementers:
- thread:delegated-task:command%3Amcp%3A22fb1800-f406-46b5-a401-a0bb9b2111ab%3Adelegate-task%3A51d77607-6261-4d67-83bd-38a8299b5466
ready: null
trivial: null
caused_by: null
created_at: 2026-12-12T18:47:38.501075208Z
---

## Goal

Make a reconstructed stretch understandable and reversible without a review inbox.

## Done when

- [ ] Group related fragments for reading without bridging idle minutes. Show the contributing spans, evidence, reason and whether each counts.
- [ ] The owner can correct a label or exclude an inference and undo it. Rerunning inference respects the correction. A stale undo cannot overwrite intervening work.

## Scope

Time on web, mobile deep links, correction and undo. Use the exclusion record from lor-qo0o. Include stale edit handling and preserve existing block editing.
