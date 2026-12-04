---
schema: atelier.item
schema_version: 3
id: lor-syp7
title: 'Phase 2b: Honest Today with plain weekly hours, non-goal categories, passive habit evidence, and unified manual timer'
status: in_review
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
- mcp:launch:783e96e0438d0eab5d2f8dd6a76a619d0699c7dd5d338c2c4d969e81375e5623
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.761443353Z
---

## Goal

Make Today honest and consolidate the web manual timer: display committed weekly hours (or `"No data yet"` when nothing was recorded) and last-touched timestamps, seed and display non-goal categories (`Work`, `Sleep`, `Leisure`, `Admin`), surface passive sensor evidence directly on habits (`Walk or work out` ← steps, `Call home` ← calls, `Message a friend` ← sms/whatsapp), and consolidate the web manual timer into one clean Start/Stop/Switch control.

## Done when

- [x] `src/db/seed.ts` seeds system non-goal category intents (`Work`, `Sleep`, `Leisure`, `Admin`) alongside `Uncategorized` and `Meetings` (excluded from Goals on `/goals`, selectable for time blocks/rules/timer).
- [x] Today shows committed weekly hours (or `"No data yet"` when zero committed time exists) and last-touched facts with zero guilt/starving phrasing, and surfaces `Work`, `Sleep`, `Leisure`, and `Admin` in the day's time breakdown.
- [x] Habit rows on Today surface passive sensor evidence directly from `observation` (steps, calls, sms/whatsapp) without requiring manual habit check-in forms.
- [x] Web manual timer is consolidated into one clean Start/Stop/Switch control (removing duplicate timer chrome), backed by the direct-commit `time_block` state machine.
- [x] `scripts/ui-check.mjs`, `pnpm typecheck`, `pnpm test`, `pnpm test:db`, and `verify-lor` Today screen checks pass.

## Scope

In: `src/db/seed.ts`, `src/routes/index.tsx`, `src/server/{today.ts,functions/,intents.ts}`, `src/components/`, `scripts/ui-check.mjs`, `tests/`.
Out: Android manual timer consolidation (`lor-0mxp`), nightly time inference (`lor-i6wd`).

## Report

Today now states facts, and the web has one timer.

- **Categories.** `src/db/seed.ts` seeds `Work`, `Sleep`, `Leisure` and `Admin` as system intents (`NON_GOAL_CATEGORIES`, inside `SYSTEM_INTENTS`). Goals reads the graph, which already drops system intents, so they never show there. They are in every picker (`pickableIntents` in `src/server/intents.ts`: the timer, the block panel and its "label this way from now on" rule), and `lor graph` lists their ids under "Not goals" so the nightly run can use `lor recategorize` with them.
- **Honest numbers.** "Goals this week" lists every active goal with its committed hours in the last seven days, or "No data yet", and "last touched". Before the waking day starts the page reads "Not yet / The waking day starts at 08:00" instead of "14h remaining" (`lor day` too). The after-hours and past-day total is committed time only; uncommitted time is shown as "not counted" instead of the old "23h recorded".
- **Where the day went.** A new panel (`dayBreakdown` in `src/server/today.ts`): counted time by intent, then the four categories (always listed), then what was not counted. `lor day` prints the same.
- **Habits.** A new panel on today, from `src/server/habitEvidence.ts`: steps and workouts, connected calls, and sent one-to-one messages over the last seven days, read from `observation`. The sensor is picked by the words in the habit's title. A quiet sensor says when it last reported. Sensing writes no `habit_completion`; "Did it" stays as one optional tap.
- **Timer.** `src/components/TimerControl.tsx` is the only web timer, in every page head: Start timer, Switch and Stop, with one picker dialog. The card under Today's arc, its picker and the old start-on-Uncategorized head button are gone. Switch is `startManualBlock`, which closes and commits the running block in the same transaction. Stop offers Undo beside the control on any page.

Calls to know about:

- The web no longer has Pause, as the brief asks for Start/Stop/Switch. A timer paused from the phone still shows "paused" and Resume. `timerFn` lost its `pause` action; the device API keeps its own.
- "Call home" shows every connected call of the week, longest first, because LoR does not know which contacts are home. Evidence matching is by title words, with no mapping table.
- A category the nightly run labels (Sleep, say) shows up among the picker's recent intents.
- The phone's timer list (`src/server/device.ts`) still leaves the categories out: Android is `lor-0mxp`.
- Not fixed: with a `LOR_WAKE_END` after midnight, the page would switch to the new date at 00:00 while the old waking day still runs. The configured end is 22:00, so it cannot happen today.
- Outside the listed scope, small and needed: `src/server/graph.ts` and `api/v1.ts` (the "Not goals" list, `lastTouched`), `skill/SKILL.md` (two lines), the spec's Today section, and the verify skill's `today.md`.

Checks: `pnpm typecheck` clean; `pnpm test` 272 passed; `pnpm test:db` 170 passed (new: `tests/today/honest.test.ts`, `tests/db/honestToday.test.ts`). `verify-lor screen` on :3857: `today`, `goals`, `people` and `clock` all ok with no browser errors. Evidence, lost at the next reboot (lor-ea15): `/tmp/lor-verify/t3-31b21d18-15e05d04dd84c6ba/syp7/`.

Round 2 (lead takeover in `a6f24150`): `pnpm typecheck` clean; `pnpm test` 30 files, 274 passed; `pnpm test:db` 20 files, 173 passed; `verify-lor screen today` ok with no browser errors (`/tmp/lor-syp7-round2-today/today.log`).

### Responses

- 1-2eub.1: fixed in a6f24150 — wait for the timer picker's loaded search input (`search.waitFor()`) before reading `[data-category]` buttons and checking focus, keeping the exact `["work", "sleep", "leisure", "admin"]` order check.
- 1-2eub.2: fixed in a6f24150 — keep `hoursByIntent` unrounded so any positive committed duration stays `> 0`, format sub-`0.05h` positive durations as `<0.1h` via `weekHoursLabel` on Today and Goals (and `<0.01` in `weekLine`), and added unit + DB tests for a 60s timer, a 10s window-boundary slice, and an empty week.
- 1-2eub.3: fixed in a6f24150 — include `habit_completion` and `metric_value` in `lastTouched` while keeping weekly hours restricted to `time_spent`, with a DB test proving a newer habit completion and metric entry supersede an older timer without changing `week_hours`.
- 1-2eub.4: fixed in a6f24150 — fall back to `payload->>'chat'` (and `o.id::text`) when `o.parties[1]` is absent in `habitEvidence.ts`, describe counts as `chats` when unresolved `@lid` chats are present, preserve SMS+WhatsApp deduplication for known recipients, and added unit + DB tests for distinct unmapped `@lid` chats.
