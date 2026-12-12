---
schema: atelier.mission
schema_version: 3
id: lor-c0o2
title: Make recorded time explainable and turn goal progress into useful daily actions
status: open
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

- [ ] Run the nightly interface twice on a test day containing mixed evidence, missing intervals, a protected timer and late evidence from seven local days ago. Verify a change from eight days ago triggers a targeted replay outside the routine window. Changed evidence revises or withdraws untouched inferences and preserves owner corrections. Database checks show no double counting or lost edits. Open the resulting session in Time, correct it, undo it and check the next run.
- [ ] In the verification server and the Android test app, trace a goal total to its projects and sessions, inspect four weeks, log a habit, correct yesterday and see sensed activity separately without increasing logged history or target progress.
- [ ] With the same fixture, use a free stretch on Today and My Day, switch to a project, reach its next action and stop. Verify the app, cover and wide layouts, pinning, section order and Home actions across reload.
- [ ] Exercise multi-select task changes and keyboard shortcuts on web. Search and invoke actions on web and launcher, including ambiguous and offline cases. Open a weekly review with sparse data, enter and correct an optional observation and verify the comparison.
- [ ] Run pnpm test, pnpm test:db, typecheck with generated routes, verify-lor flows and Mac Android and shared tests on the integrated tree. Record evidence, remaining limitations and activation instructions in Result. Live inference accuracy and real Fold ergonomics remain field checks.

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
