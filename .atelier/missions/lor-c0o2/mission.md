---
schema: atelier.mission
schema_version: 3
id: lor-c0o2
title: Make recorded time explainable and turn goal progress into useful daily actions
status: done
labels: []
lead: thread:delegated-task:command%3Amcp%3Ac84542e6-83ac-4283-bf0a-5a5c6bc5306e%3Adelegate-task%3Aef8e58ea-62cc-43e9-81b6-ef8dab7a086d
planners:
- 81d6a462-6e6f-4393-981c-a6756bb36fae
created_at: 2026-12-12T18:47:02.079827855Z
---

## Why

On December 12, 2026, Sumeet asked us to implement the recovery recommendations after reviewing the December reset. The new daily screens still miss work that has no existing time block. A weekly total alone cannot tell him what moved or what to do with a free half hour.

## Outcome

LoR accounts for supported project time, explains it, and respects a correction on later runs. The dashboard, app and launcher connect the current session and the next useful action to visible goal and habit history. Routine use never requires bookkeeping.

## Success criteria

- [x] Run the nightly interface twice on a test day containing mixed evidence, missing intervals, a protected timer and late evidence from seven local days ago. Verify a change from eight days ago triggers a targeted replay outside the routine window. Changed evidence revises or withdraws untouched inferences and preserves owner corrections. Database checks show no double counting or lost edits. Open the resulting session in Time, correct it, undo it and check the next run.
- [ ] In the verification server and the Android test app, trace a goal total to its projects and sessions, inspect four weeks, log a habit, correct yesterday and see sensed activity separately without increasing logged history or target progress.
- [ ] With the same fixture, use a free stretch on Today and My Day, switch to a project, reach its next action and stop. Verify the app, cover and wide layouts, pinning, section order and Home actions across reload.
- [x] Exercise multi-select task changes and keyboard shortcuts on web. Search and invoke actions on web and launcher, including ambiguous and offline cases. Open a weekly review with sparse data, enter and correct an optional observation and verify the comparison.
- [x] Run pnpm test, pnpm test:db, typecheck with generated routes, verify-lor flows and Mac Android and shared tests on the integrated tree. Record evidence, remaining limitations and activation instructions in Result. Live inference accuracy and real Fold ergonomics remain field checks.

## Scope

The first working slice, lor-qo0o, takes the agent through the CLI to a day read. Then lor-1jxb adds correction and explanation, and lor-4gam delivers history. Build context and suggestions in lor-4s3y, launcher customization in lor-iwab and task tools and search in lor-uh4l. Weekly review lor-0j7o can start once history lands. Serialize shared files, migrations, builds and test database use. No separate infrastructure is needed up front.

Leave desktop collection conditional on evidence of missed non-T3 computer use. Keep external integrations, automatic habit completion, decaying scores, mandatory confirmation, new wall screens and the old layout editor out of scope.

## Authority

Implement and test reversible changes, including additive schema when used, and update product documentation. Use synthetic data and the test database during development. No destructive changes, new credentials, spend, outside messages, unattended live edits, production rollout or physical phone install in this mission. Preserve the existing trust boundaries and direct commitment rules. Never weaken checks to get a pass.

## Plan responses

- 1-1icj.1: fixed in acf8eee3d571c0bbd5b6574cc904264c7fe86140
- 1-1icj.2: fixed in acf8eee3d571c0bbd5b6574cc904264c7fe86140
- 1-xil0.1: fixed in acf8eee3d571c0bbd5b6574cc904264c7fe86140
- 1-xil0.2: fixed in acf8eee3d571c0bbd5b6574cc904264c7fe86140

## Result

All seven planned items and one fix are merged on `main` at `f0609e1a`. LoR now reconstructs supported project time each night, explains it in Time and respects a correction; Goals shows four weeks of goal and habit history; Today and My Day offer a next action and the running project; My Day and Home can be arranged and pinned; Goals manages many tasks at once; search acts on web and launcher; and `/review` gives a weekly review. None of it is live.

Two success criteria are left unticked. The installed Android app was not driven on the integrated tree, because T3 Code's device tools could not take a screenshot in two attempts (the Mac did not answer SSH; on boat, scrcpy's server failed to load). Item lor-gehy holds that check.

### What merged

- lor-qo0o `984705d4`: nightly reconstruction through `lor reconstruct`, exclusions, and a replay queue for evidence of any age. Migration 0017.
- lor-1jxb `450e8c40`: sessions in Time with a reason per piece, relabel and "Don't count it", each with Undo.
- lor-4gam `8a9a1475`: four weeks of goal hours by project and session, 28 days of habit logs, sensed days apart and never counted. Migration 0018.
- lor-4s3y `2195b6b7`: one suggestion for a free stretch on Today and My Day, and the running project's next step, notes and open work.
- lor-iwab `5ce0dbc1`: My Day section order and hiding, pins, goal and habit blocks on Home, and a Goals detail that survives a fold.
- lor-uh4l `c5928b09`: Manage tasks on Goals (`m`), and search with explicit actions on web and launcher.
- lor-0j7o `a3115060`: Weekly review at `/review`, optional mood and energy entries, a note per week. Migration 0019.
- lor-g0ry `f0609e1a`: the Goals browser check expects Review in the rail. The closing verification found it stale; no product code changed.

Review pace: 15 rounds for 8 items, 1.9 each. A reviewer took 3 minutes a round at the median and 10 at most. Rounds after the first found no new findings.

### Evidence

A thread that wrote none of it checked `a3115060`; its report and 465 files are in `~/lor-evidence/lor-c0o2/` (`RESULT.md`, `manifest.json`).

- Criterion 1, verified. The nightly CLI on the test server counted 50 supported minutes on the test day, left the 10-minute protected block and the unsupported intervals alone, and wrote nothing on an unchanged second run. Evidence seven days old was in the routine scan; a change eight days old queued a targeted replay. Changed evidence revised and withdrew untouched inferences. A correction in Time survived a replay, Undo restored the label, and the next run kept the three pieces. SQL found no overlapping intervals. The protected block in this run was a manual one; a running or paused timer's protection is covered by `pnpm test:db`.
- Criterion 2, web and shared renderer only. Four weeks, two projects and six sessions traced from one goal; habit progress went 0, 1, 2, 1 through log, log yesterday, remove yesterday; 9,000 sensed steps counted for nothing. The installed app was not driven.
- Criterion 3, web and browser lab only. Suggestion start, switch to a project, next action and stop on web; fold, pin, section order and Home actions in the lab. lor-iwab's own item drove pins, section order and Home blocks on the Fold emulator, including an app restart. Persistence across reload was not rechecked on the integrated tree, and the lor-4s3y surfaces have never been on an emulator.
- Criterion 4, verified. Multi-select changes and the `m`, `/`, `j`, `x`, `a`, `d`, `?` keys on web; ambiguous search offered choices and wrote nothing; explicit actions reached the test database; the weekly review handled sparse and empty weeks and a corrected entry. Launcher search with ambiguous and offline cases was driven on an emulator in lor-uh4l's item on its final build, and in the lab on the integrated tree.
- Criterion 5, verified. `pnpm test` 324, `pnpm test:db` 234, typecheck with generated routes, Android unit tests 167 debug and 167 release, shared module 340 Android host and 338 Node. Android ran on boat because the Mac did not answer. Today, People, Notes and Clock passed at `a3115060`; Goals failed there on the stale rail check and passes all 41 checks at `f0609e1a`, where the reviewer of lor-g0ry reran the other four.

### Limitations

- Native acceptance is open in lor-gehy. The app's Goals history, habit log, suggestion, running project and Weekly review link have been seen only in the lab, or built and unit-tested.
- Undo of a relabel or "Don't count it" is offered until the next action or page change. After that the way back is relabelling or Reconsider.
- The phone has no session view of its own and opens the web Time page. The Weekly review opens in the browser too.
- My Day's arrangement can be changed while Home is locked.
- There is no `lor review` command and no phone API for mood and energy entries.
- Mid-week, the review's hours differ from the Goals page: Goals counts the last seven days, the review the calendar week.
- LoR trusts the timestamps on T3 messages and cannot tell a thread the owner wrote in from one an agent wrote in. The nightly instructions carry that rule.
- A first import of a long WhatsApp history queues every day with a sent message; the nightly works through seven days a night.
- The Clock browser flow passes only on freshly loaded demo data (`verify.mjs demo`), not straight after the other flows.
- Item evidence under `/tmp/lor-verify/` does not survive a reboot (lor-ea15), and the verify skill names an `atelier evidence record` command that does not exist (lor-lrt8).
- Live inference accuracy and real Fold ergonomics remain field checks (lor-znfb).

### Activation

Nothing was deployed and no live data changed.

1. Deploy: `pnpm db:migrate` (0017, 0018, 0019, all additive), then `pnpm build && systemctl --user restart lor-web`.
2. From a thread the owner is in, write the nightly's new instructions to the live `agent` page: `diff <(lor page read agent --md | tail -n +2) src/db/pages/agent.md`, fold any live edit back into the file, then `lor page update agent --base <version> --file src/db/pages/agent.md --note lor-c0o2`. Until then the nightly keeps labelling time with `lor recategorize`.
3. The phone gets the new app only when the owner says so.
