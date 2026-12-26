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

After the card stack and the six tables are gone, the owner's day runs as it did. This item checks the live service once both removals are deployed, and its report is the evidence the mission closes on. It reads and changes nothing.

## Ready for review

The lead completes this list when lor-zo1h is merged and deployed. What the mission's Outcome needs from it:

- [ ] Straight after the last deploy, the reads the assistant's runs make answer without error (such as `lor context --md`, `lor mail pending`, `lor work list`, `lor reconstruct pending` and `lor day`).
- [ ] The next scheduled run of each of `assistant-nightly`, `assistant-brief`, `assistant-mail` and `assistant-work` after the last deploy ended without error, by its journal. None is started by hand: the nightly and the brief run once a day, so this item stays open until both have run.
- [ ] `/device/` answers the reads the phone and the voice app make.
- [ ] Review and Today load with the day's data.
- [ ] The wall display's endpoint draws a frame.
- [ ] The live database has none of the seven tables, and `lor status` shows every job healthy.
- [ ] Anything found broken is filed as an item and named in the report.

## Scope

- Reading the live service and its journals, and this item's report.
- Out: any write to the live service, time-block undo there included (lor-zo1h proves undo on the test server), starting an assistant unit by hand, and fixing what it finds, beyond filing it.
