---
schema: atelier.item
schema_version: 3
id: lor-0j7o
title: Give the owner an automatic weekly review and optional energy and mood history
status: changes_requested
mission: lor-c0o2
labels: []
priority: medium
blocked_by:
- lor-4gam
implementers:
- thread:delegated-task:command%3Amcp%3A65ec73bf-0696-4577-ade9-24c68a74a3cf%3Adelegate-task%3A318f3d50-49d9-4d11-b396-0ef5089f7dc7
ready: null
trivial: null
caused_by: null
created_at: 2026-12-12T18:47:38.866381656Z
---

## Goal

Open a weekly review without filling in a form. See where counted time went, how habits changed, what advanced, and what to try next.

## Done when

- [x] Compare consecutive local weeks, explain missing data, and distinguish agent outcomes from owner activity. Show project movement, habits, neglected intentions and up to three next steps selected from stored project next actions and open tasks by rules over progress and due dates. Show why each was picked and omit empty suggestions. No model call on page load.
- [x] Voluntary mood and energy entries can be viewed and corrected alongside activity. Show descriptive patterns only with enough observations, never a score or prompt. Verify sparse and empty weeks, local boundaries and mobile layout.

## Scope

Automatic read-time dashboard review with a phone entry point, weekly notes, optional mood and energy logging, navigation and tests. No new scheduled messages.

## Report

The owner can now open `/review` (rail and top strip: Review, and "Weekly review" on the app's Goals page) and see the week without filling anything in. It shows where counted time went against the week before, what the agent did apart from what the owner did, why some days are empty, what moved, how habits changed, what went quiet, and up to three next steps with the rule that picked each one. Mood and energy are optional entries made and corrected on the same page.

**What changed**
- `src/server/review.ts` (new), read when opened, with no model call and nothing stored:
  - A week is a local calendar week, Monday to Sunday (`?week=` takes any day of it; a week that has not begun is refused). A running week is also compared with the same weekday and wall-clock time of the week before (`prev_same_point_hours`).
  - Counted hours are commitments merged over `[t, t_end]`, split by source. The owner's share is the timer and edits. The agent's share is `origin = 'inferred'` or `via = 'agent'`. Rules are `via = 'rule'`. A task finished `via = 'agent'`, or assigned to the agent, counts as the agent's.
  - Empty days are explained (`explainGaps`): days not begun yet, days the phone sent nothing, days the phone reported but nothing was counted, and sensed fill time nobody labelled (with links to Time). An empty week before is also named.
  - Day by day: counted hours (with the agent's part), uncounted fill hours, phone record count, habit logs, tasks done and mood/energy entries.
  - What moved lists each goal, then its projects, with this week's and last week's hours and the tasks done in each. Habits use `habitWeeks` from lor-4gam over the two calendar weeks; a daily habit's running week is out of the days begun. Quiet shows active goals, projects and habits older than 14 days with nothing recorded in 14 days.
  - Next steps (`pickNextSteps`, pure) are shown for this week and last only. The rules, in order: the owner's overdue tasks, then tasks due within 7 days, then the next step of the project that moved last under a goal behind its target pro rata, then the stored next step of a project quiet for two weeks. One per task and project, at most three, each with a `why`. Empty text is dropped, and the section is hidden when nothing qualifies.
  - Patterns (`checkinPatterns`, pure) look at the 28 local days ending with the reviewed week. They need at least 8 entries on 4 days for a measure, and at least 3 entries on each side of a comparison. They say what the noted values averaged on days with more counted time against the rest (split at the middle day), and before noon against later, with counts. There is no score and no prompt.
  - `saveWeekNote` stores the week's note as the wiki page `weeks/<iso week>` (e.g. `weeks/2026-w50`). It creates the page on the first save and then saves through `updatePage`'s stale-base check.
- `src/server/checkins.ts` (new) and table `checkin` (migration `0019_regular_talkback.sql`, additive). Each entry has `t`, `mood` and `energy` (1 to 5, either may be left out, not both; CHECK constraints) and a note. Add, correct (whole entry, time included) and remove. A time in the future is refused.
- `src/server/functions/review.ts` and `src/routes/review.tsx`: the page and its server functions. Entry times come from the server in the owner's zone (`hm`, `date`, `now_hm`), so nothing is formatted in the browser's zone and a fixed test clock works.
- Android: `FocusView.kt` adds a "Weekly review" link on the app's Goals page (`full`), which opens `/review` in the browser like the other dashboard links.
- Spec: a `checkin` row in the data model, a `/review` row in the UI table, and the "When wanted" bullet renamed to Planning tools.

**Evidence** (commit e9eba060)
- `pnpm typecheck` passes (generated route tree with `/review` added; the build regenerates it). `pnpm test`: 324 passed, including `tests/review/review.test.ts` (14 tests). They cover calendar weeks cut at now, refusals, the 169-hour week of the 1 Nov DST change, the same-point comparison, labels and note slugs, time sources, next-step order, dedupe and cap and the empty case, gap explanations, and pattern thresholds with exact sentences.
- `pnpm test:db`: 230 passed on the full suite, then `tests/db/review.test.ts` (6 tests) again after the last change:
  - A mixed week: the owner's 2h against the agent's inferred 1h, tasks done by the owner and by the agent, 1.5h sensed and uncounted on Wednesday, a silent Thursday, and future Friday to Sunday. Last week's 5h, with 4h by the same point. Movement, habits (2 of 4 days against 5 of 7), the quiet project, and next steps overdue → due → behind with their sentences. After those are done, behind → quiet. Last week's review has next steps; two weeks back has none.
  - Goal-then-its-projects ordering.
  - An empty week: zero totals, no suggestions, the silent-days and empty-week-before gaps.
  - Sunday/Monday local midnight: a session split 0.5h/0.5h, a task done at 00:10, and entries on either side.
  - Entries: refusals (empty, out of range, fractional, future). Patterns appear with 8 entries on 4 days and go back to "needed" after a correction and a removal. Entries never add counted time.
  - The week note: create, update, a second create refused, a stale base refused.
- Web on the verify server (:3857, test DB, demo set, `LOR_FAKE_NOW=2026-12-10T12:00`), in `/tmp/lor-verify/life-on-rails-lor-0j7o/review/` (`review-flow.mjs`, `review-flow.log`):
  - `1-week.png`: the running week.
  - `2-entry-note.png`: an entry added (mood 3, energy 4) and corrected (energy 2), with the note saved (`weeks/2026-w50` version 1 in the DB); the entry was then removed.
  - `3-prev-week.png`: the previous week through ←.
  - `4-sparse.png`: the week of 7 Sep, with no data. It shows the silent-days and empty-week-before explanations, no next steps, and an empty "What moved".
  - `5-phone.png` and `6-phone-entry.png`: at 412px, 0px horizontal overflow.
  - No browser errors.
  - Found and fixed while checking: the new-entry time came from the browser's clock, so the fixed-clock server refused it as future. It now comes from the server. Projects were listed after all goals instead of under their goal.
- Android (`android/mac-build.sh`; `mac` did not answer, so it ran on boat after `boat resume`): BUILD SUCCESSFUL. The debug APK, `testDebugUnitTest`, `testReleaseUnitTest`, `:homecore:allTests` and the lab bundle ran 1012 tests with 0 failures. Output is in `/tmp/lor-verify/life-on-rails-lor-0j7o/android/`. The VM was stopped afterwards.

**Not done, and why**
- The app's new link was not drawn in the lab or on an emulator. It is one `Link` beside "Manage goals", built and tested on boat. The review itself is a dashboard page, checked at phone width.
- There is no agent read (`lor review`) and no device API for entries. Scope asked for a dashboard review with a phone entry point and no new scheduled messages.
- Live: migration 0019 must be applied when this deploys (`pnpm db:migrate`). Nothing was deployed or applied to the real database.
- Weeks are calendar weeks, unlike Goals' rolling seven days, so this week's hours here differ from Goals' headline mid-week. That is on purpose: "consecutive local weeks".

**Round 2 (answers review 1-d7r1)**, commit after the review:
- 1-d7r1.1: counted time now loads up to now, not to the reviewed week's end. The next steps read this week's real hours whichever week is open, and every total still clips to its own week. A new DB test covers both a met goal and a part-met goal, opening this week and last; the explanation gives the real 3h.
- 1-d7r1.2: a project's dated written last change (`last_change_summary` and `last_change_at`, which `completeNextStep` writes) is progress. It appears in What moved for the project and its goal (`noted`, `prev_noted`), and it counts as "last recorded" for Quiet and for picking the project that moved last. Counted hours still come only from time commitments. New DB test: a completed next step with no timer or task shows under the project and goal, is not quiet, and the week after shows as the week before's.
- 1-d7r1.3: goals and projects stay in What moved with outcomes in either week. Last week's tasks are `prev_done` and are shown dimmed as "The week before: Done: …", with the agent's marked. New DB test: one owner task and one agent task finished only last week.
- The three new tests fail against the round-1 code and pass now. `pnpm typecheck`, `pnpm test` (324) and `pnpm test:db` (234) pass. The web flow was re-run on a rebuilt server with no browser errors and 0px overflow at 412px; last week's What moved shows "Done:" lines for the week before. Evidence is in `/tmp/lor-verify/life-on-rails-lor-0j7o/review-r2/`.

### Responses

- 1-d7r1.1: fixed in 2f8103c42124b985475cd703524bba2a3b1a00a3
- 1-d7r1.2: fixed in 2f8103c42124b985475cd703524bba2a3b1a00a3
- 1-d7r1.3: fixed in 2f8103c42124b985475cd703524bba2a3b1a00a3
