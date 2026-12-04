---
schema: atelier.item
schema_version: 3
id: lor-syp7
title: 'Phase 2b: Honest Today with plain weekly hours, non-goal categories, passive habit evidence, and unified manual timer'
status: open
mission: lor-5soc
labels:
- reset
- phase-2
- dashboard
priority: high
blocked_by:
- lor-00gq
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.761443353Z
---

## Goal

Make Today honest and consolidate the web manual timer: display plain weekly hours (or `"No data yet"` when nothing was recorded) and last-touched timestamps, support non-goal categories (`Work`, `Sleep`, `Leisure`, `Admin`), surface passive sensor evidence directly on habits (`Walk or work out` ← steps, `Call home` ← calls, `Message a friend` ← sms/whatsapp), and consolidate the web manual timer into one clean Start/Stop/Switch control.

## Done when

- [ ] Today shows plain weekly hours (or `"No data yet"` when zero time was recorded) and last-touched facts with zero guilt/starving phrasing, and surfaces non-goal categories (`Work`, `Sleep`, `Leisure`, `Admin`) in the day's breakdown.
- [ ] Habit rows on Today surface passive sensor evidence directly from `observation` (steps, calls, sms/whatsapp) without requiring manual habit check-in forms.
- [ ] Web manual timer is consolidated into one clean Start/Stop/Switch control (removing duplicate timer chrome), backed by the existing `time_block` state machine.
- [ ] `pnpm typecheck`, `pnpm test`, `pnpm test:db`, and `verify-lor` Today screen checks pass.

## Scope

In: `src/routes/index.tsx`, `src/server/{today.ts,functions/,intents.ts}`, `src/components/`, `tests/`.
Out: Android manual timer consolidation (`lor-0mxp`), nightly time inference (`lor-i6wd`).
