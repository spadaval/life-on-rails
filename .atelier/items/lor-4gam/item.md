---
schema: atelier.item
schema_version: 3
id: lor-4gam
title: Show four weeks of goal progress and habit history with editable evidence and logs
status: in_review
mission: lor-c0o2
labels: []
priority: medium
blocked_by:
- lor-1jxb
implementers:
- thread:delegated-task:command%3Amcp%3Af5a577a0-50b3-4949-9ba2-8588c0322612%3Adelegate-task%3A89ddfd18-018b-49fb-b069-77b2b7bd112b
ready: null
trivial: null
caused_by: null
created_at: 2026-12-12T18:47:38.572031555Z
---

## Goal

Show what moved each goal and how often habits happened, including recent corrections.

## Done when

- [x] Goal detail shows four comparable weeks, last progress, recent completed work, contributing projects and sessions with links to Time, and a next action. Overlapping descendants count once.
- [x] Habits show dated logs, daily or weekly frequency and flexible targets, editable evidence sources including none, and corrections for missed or erroneous logs including yesterday. Sensor evidence alone never writes a completion, fills a logged day, increases a logged count or advances a target on any surface. Test an evidence-only day. Verify timezone boundaries and app rendering.

## Scope

Dashboard Goals, shared history queries and device data, app Goals, sensor configuration, habit log edits. Preserve the current rolling seven local days for headline hours.

## Report

Goals now answers "what moved this goal over the last four weeks, and what next", and a habit shows which days it happened, with sensed activity drawn apart and never counted. A missed or wrong log, yesterday's included, can be fixed from the web and the app.

**What changed**
- `src/server/history.ts` (new) is the shared history read. A goal's or project's four rolling weeks are comparable: the last is the headline window (today and the six local days before, up to now, unchanged), and the three before it end where the next starts, at local midnights. Hours are merged intervals over the intent and its descendants, so time two projects share counts in each project and once in the total. It also returns where the hours came from (projects under it at any depth, plus time under no project; these add up to the total), the latest progress (time ended, task done, habit or metric logged), tasks done in four weeks, up to 12 sessions with a link into Time (`/?view=time&date=…&block=<id>`) and a `when` label formatted in the owner's zone, and the next action. For a project the next action is its own card's next step; for a goal it is the next step of the open project that moved last, else its first open task.
- A habit's history has 28 local days with `logged` counts and `sensed` words, four weeks against the target (a daily habit counts days that met its count, out of 7; a weekly one counts logs against its number, on any days) and the current progress. Only `habit_completion` rows count. `habitWeeks` and `habitProgress` are pure, and a test shows that sensed days leave weeks and progress unchanged.
- Evidence source: new nullable column `intent.evidence_source` (`movement|calls|messages|none`, CHECK constraint, migration `0018_tan_maria_hill.sql`, additive). Null keeps the old behaviour (read from the title). `habitRows` (Today) and the history both use `evidenceKind(source, title)`. `sensedByDay` groups observations by the owner's local day.
- Corrections: `commitHabit` now refuses a date after today. New `removeHabitLog` removes a habit's log by id or the latest on a local day, and refuses another habit's log. New server functions `habitFn` (with `date`), `habitRemoveFn` and `intentHistoryFn`. `POST /device/habit` takes `date` and `remove`. For the agent, a read-only `lor intent history <id>` (`GET /api/v1/intents/:id/history`, markdown) is listed in `skill/SKILL.md`; the agent still cannot remove logs.
- Web (`src/routes/goals.tsx`, `src/components/History.tsx`): the side panel loads the history with the page (`loaderDeps` on `id`). A goal or project gets week bars against the target, last progress, next action, "Where the hours came from", sessions with "In Time" links, and done tasks. A habit gets the 28-day grid (filled = logged, ring = sensed and not counted, ×N for several), a per-week done/of, a picked-day box with Did it, Log this day, Log again, Remove a log and Log yesterday, the evidence-source select (by title, steps and workouts, calls, sent messages, none), and the logs with Remove.
- Device and app: `/device/home` `focus.goals[].history` and `focus.habits[].history` (six sessions, five done tasks). Kotlin `DayFocus` gives the new fields defaults, so older replies still parse. On the app's Goals page a goal row shows "4 weeks: …" and opens in place to its bars, last progress, next action, sources and sessions (each opens Time). A habit row shows a 28-day strip (sensed = cyan tick under the day) and opens to its weeks and to yesterday's and today's logs, with Log and Remove (`PanelActions.habitDay`, `LorWrites.habit(id, date, remove)`, `LorClient.habit`). My Day is unchanged apart from the progress wording. `HabitDays` (homecore, pure) recounts as the server does, for the lab.
- Lab: new state `app-goals` (`where.open` `DAY_PAGE`) draws the app's Goals page; STATES.md lists it. `DemoDay.kt` was regenerated. `scripts/lab/demo-fixture.mjs` now renumbers ids inside strings too (session links), so the fixture stays the same across demo reloads (`--check` passes after a reload). New gesture script `scripts/lab/panels/goal-history.mjs`.
- Spec: Habits, `/goals`, the LoR app and Progress (`/device/home`).

**Evidence** (commit cc7aa94d)
- `pnpm typecheck` passes (generated routes copied from main). `pnpm test`: 293 passed, including `tests/hours/history.test.ts`: the weeks, the end of daylight time on 1 Nov, clipping, daily and weekly targets, sensed days never counting, and the evidence choice. `pnpm test:db`: 213 passed, including `tests/db/history.test.ts` (7 tests):
  - a goal with two projects and a task under both: the shared 30 minutes counted once, the projects' and the "under no project" hours adding up to the total, the current week equal to Goals' `week_hours`, session links, done work, last progress, next action that follows the project that moved last, and the API markdown;
  - an evidence-only day (steps and a workout, no log) stays `logged: 0` and moves no week, progress or Today count, and no commitment is written; evidence `none` removes the sensed words and keeps the logs;
  - a chosen source (`calls`) on a title that names none;
  - corrections: two logs today, yesterday logged late, a future date refused, removal by id and by date, a second removal refused, another habit's log refused;
  - midnight edges: logs at 23:30 and 00:15 PDT and a workout at 23:50 fall on the owner's local days, and a past-day log lands at local noon;
  - the device: log yesterday, log today, remove today's, refuse a datetime, and `/device/home` carrying weeks, days and sensed words apart from logs.
- Web on the verify server (:3857, test DB, demo set, `LOR_FAKE_NOW=2026-11-17T15:00` for the drive), `/tmp/lor-verify/life-on-rails-lor-4gam/4gam/`:
  - `goal/goals.png`: Ship the Field Guide app with four weeks, sources, 9 sessions, next action. `habit/goals.png`: Run.
  - `web-habit/`: `habit-flow.mjs` and its output. Yesterday went 1 → 2 → 1 with the week staying 4/7 d. A missed 5 Nov logged (`2-after.png`: 1/7 d that week). The call habit showed 1 sensed day and 0 logged days. Evidence `none` showed 0 sensed days and still 0 logged; back to by title showed 1 again. No browser errors.
  - Found and fixed while checking: session times caused a React hydration error (#418) because they were formatted in the browser's zone. They are now formatted on the server.
- App rendering, browser lab (same homecore code, `android/web-dev.sh`), in `lab/`:
  - `01-current_app-goals.png`: the Goals page.
  - `goal/final.png`: the open goal, with bars, last progress, next action, sources and sessions.
  - `run/final.png` and `recording.webm`: `goal-history.mjs` opens Portuguese lesson and logs yesterday. It reads "Yesterday · 2 logged" with Remove, and the week stays 4 of 7 days.
- Android on the Mac (`android/mac-build.sh`): debug APK, `testDebugUnitTest`, `testReleaseUnitTest`, `:homecore:allTests` (including `HabitDaysTest` and STATES.md's catalogue check) and the lab bundle. BUILD SUCCESSFUL, 962 tests, 0 failures: `/tmp/lor-verify/life-on-rails-lor-4gam/4gam/android/`. `:homecore:wasmJsNodeTest` also passes here in the capped scope.

**Not done, and why**
- No emulator run: the item asks for app rendering, and the lab draws the same composables from a real `/device/home` reply. The mission's acceptance criterion runs the Android test app, which is a later step.
- Live service: migration 0018 has to be applied when this deploys (`pnpm db:migrate`). Nothing was deployed or applied to the real database.
- The web's "With the agent" and one-off columns squeeze to a letter per line when a side panel is open at 1500 px (visible in `goal/goals.png`). That layout existed before this change, and I did not change it.
- A weekly habit's "week" is the rolling seven local days, the same window as the headline hours, not a calendar week.

**Round 2 (answers review 1-y0g9)**
- Removals (b9b4ea88): `removeHabitLog` now locks the habit's `intent` row and deletes with `RETURNING`, so a second removal waits and sees the first one's delete. It reports success only for a row it deleted, and the habit and type checks stay. The habit panel also sends one write at a time and disables its controls while one runs. New DB test: five rounds of two concurrent date removals starting with two logs remove two different rows, and of two concurrent removals of one id exactly one succeeds and the other gets "no log". The test fails against the old writer ("expected 1, got 2"). Through the web, a double-click on Remove a log with yesterday at 2 sends one POST and leaves 1 (`/tmp/lor-verify/life-on-rails-lor-4gam/4gam/web-dblclick/`).
- Goals flow (10feed87): `scripts/ui-check.mjs` waits for the task panel's own Title textarea before reading it, with no sleep and the same assertion. `verify.mjs screen goals` passes in full on a rebuilt server on the real clock, 1100px and 412px included (`/tmp/lor-verify/life-on-rails-lor-4gam/4gam/goals-flow/goals.log`). The verify-lor Goals reference now describes the history panel.
- `pnpm typecheck`, `pnpm test` (293) and `pnpm test:db` (214) pass.

### Responses

- 1-y0g9.1: fixed in b9b4ea884076cb8fbe902c3d5348542d4e160928
- 1-y0g9.2: fixed in 10feed87c6360de8f2b0e291bc7878f45fbff89c
