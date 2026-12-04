---
schema: atelier.item
schema_version: 3
id: lor-syp7
title: 'Phase 2b: Honest Today with plain weekly hours, non-goal categories, passive habit evidence, and unified manual timer'
status: building
mission: lor-5soc
labels:
- reset
- phase-2
- dashboard
priority: high
blocked_by:
- lor-00gq
implementers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A5850e218-07e6-4264-b492-e47a9fb2addc
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.761443353Z
---

## Goal

Make Today honest and consolidate the web manual timer: display committed weekly hours (or `"No data yet"` when nothing was recorded) and last-touched timestamps, seed and display non-goal categories (`Work`, `Sleep`, `Leisure`, `Admin`), surface passive sensor evidence directly on habits (`Walk or work out` ← steps, `Call home` ← calls, `Message a friend` ← sms/whatsapp), and consolidate the web manual timer into one clean Start/Stop/Switch control.

## Done when

- [ ] `src/db/seed.ts` seeds system non-goal category intents (`Work`, `Sleep`, `Leisure`, `Admin`) alongside `Uncategorized` and `Meetings` (excluded from Goals on `/goals`, selectable for time blocks/rules/timer).
- [ ] Today shows committed weekly hours (or `"No data yet"` when zero committed time exists) and last-touched facts with zero guilt/starving phrasing, and surfaces `Work`, `Sleep`, `Leisure`, and `Admin` in the day's time breakdown.
- [ ] Habit rows on Today surface passive sensor evidence directly from `observation` (steps, calls, sms/whatsapp) without requiring manual habit check-in forms.
- [ ] Web manual timer is consolidated into one clean Start/Stop/Switch control (removing duplicate timer chrome), backed by the direct-commit `time_block` state machine.
- [ ] `scripts/ui-check.mjs`, `pnpm typecheck`, `pnpm test`, `pnpm test:db`, and `verify-lor` Today screen checks pass.

## Scope

In: `src/db/seed.ts`, `src/routes/index.tsx`, `src/server/{today.ts,functions/,intents.ts}`, `src/components/`, `scripts/ui-check.mjs`, `tests/`.
Out: Android manual timer consolidation (`lor-0mxp`), nightly time inference (`lor-i6wd`).
