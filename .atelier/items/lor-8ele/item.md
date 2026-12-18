---
schema: atelier.item
schema_version: 3
id: lor-8ele
title: Today names the end of the waking day beside the remaining hours
status: open
mission: null
labels: []
priority: low
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-18T04:54:16.331Z
---

## Goal

Help someone glancing at Today tell the length of their remaining day from the time before the next appointment. At 09:00 the clock fixture shows “13h remaining” and “next in 30m” together under the 09:30 event. Only the Time view makes the 22:00 end of the waking day clear. Neon flagged the ambiguity and it remains in the integrated clock check.

## Done when

- [ ] On Today, a reader at 09:00 can tell that the waking day ends at 22:00 and the appointment starts in 30 minutes without opening Time. This also holds at phone width.
- [ ] The clock check covers the waking day with and without an event, and retains the existing before-wake and after-hours behavior.

## Scope

Use the existing waking-day boundaries in the Today header. No changes to scheduled events, time accounting or stored preferences.
