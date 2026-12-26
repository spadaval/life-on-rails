---
schema: atelier.item
schema_version: 3
id: lor-5h1r
title: After the removals, the assistant runs and the screens still work
status: open
mission: lor-a2s1
labels: []
priority: medium
blocked_by:
- lor-ies9
- lor-scul
- lor-zo1h
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-26T07:05:50.019Z
---

## Goal

After the card stack and the six tables are gone, the owner's day runs as it did. This item checks the live service once both removals are deployed, and its report is the evidence the mission closes on.

## Ready for review

The lead completes this list when lor-zo1h is merged. What the mission's Outcome needs from it:

- [ ] One run each of `assistant-nightly`, `assistant-brief`, `assistant-mail` and `assistant-work` after the last deploy ended without error, by its journal.
- [ ] `/device/` answers the reads the phone and the voice app make.
- [ ] Review and Today load with the day's data, and undoing a time-block change restores the block.
- [ ] The wall display's endpoint draws a frame.
- [ ] The live database has none of the seven tables, and `lor status` shows every job healthy.
- [ ] Anything found broken is filed as an item and named in the report.

## Scope

- Reading the live service and its journals, and this item's report.
- Out: fixing what it finds, beyond filing it.
