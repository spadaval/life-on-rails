---
schema: atelier.review
schema_version: 3
round: 1
commit: 5505a5a5275d46ab35987c55f579be65b6dc4170
reviewers:
- thread:delegated-task:command%3Amcp%3A413a6c44-f4c4-439c-a1df-76650db13194%3Adelegate-task%3Aed9948df-ac35-480d-998b-ea6e1964a267
model: gpt-6.1-sol
verdict: changes
created_at: 2026-12-01T07:22:38.373931880Z
---

## Summary

Complexity: high. This small watch introduces durable silence, recovery and message-attempt state in observations.
Value: high. The owner explicitly requested an alert for phone outages that otherwise go unnoticed for days.
Risk of merging: medium. It sends an automatic WhatsApp message; mark-before-send and the daily cap limit duplicate notifications, but recovery history is currently wrong.

The value warrants the implementation's size. I reviewed `git diff main...5505a5a5275d46ab35987c55f579be65b6dc4170`, the observation writer/schema, scheduler, status path, channel send/serialization and waking-window helpers against each Done when line. I also checked the spec changes and lor-ppk5's plan.

Validation in this checkout: `node_modules/.bin/tsc --noEmit` passed; `node_modules/.bin/vitest run` passed all 235 tests in 28 files; `node_modules/.bin/vitest run --config vitest.db.config.ts` passed all 162 tests in 20 files, including the seven new watch tests. These are the binaries behind the three requested pnpm scripts; the Report explains the worktree's linked-node_modules restriction. `git diff --check` passed. Calling `getStatus()` against the test database with the channel off listed `phone_watch` with schedule `every 300s`.

Two additional probes exercised the real watch against `life_on_rails_test` inside a transaction rolled back afterwards. They reproduced the findings below. No production data was changed and no real channel message was sent. Deployment and actual WhatsApp delivery were not exercised.

## Finding 1: Important: PostgreSQL timestamp precision makes the recovery point to the old upload
Recommendation: fix now

In `src/server/phoneWatch.ts:19-22`, `phoneLastReport` converts PostgreSQL's microsecond timestamp to a JavaScript Date and ISO string, losing sub-millisecond precision. The recovery query at lines 61-63 then compares the original timestamps against that truncated string. The very upload that began the silence satisfies `ingested_at > since` whenever it has nonzero microseconds, so `min(ingested_at)` selects it instead of the first returning upload.

Reproduced with an Android arrival at `2026-11-20T19:00:00.123456Z`, a watch pass at `21:05Z`, a returning arrival at `23:00Z` and a pass at `23:05Z`. The resulting back observation has both `payload.back` and `t_start` equal to `19:00:00.123Z`, rather than `23:00Z`. This silently places recovery before the detected outage and makes the recorded silence appear to last zero seconds. Production `ingested_at` defaults to PostgreSQL `now()`, whereas the tests insert millisecond-exact Dates, so the existing return test hides this normal case.

Keep a consistent comparison precision or preserve the exact database boundary so the pre-silence upload cannot match the recovery query. Add a database regression with a six-digit fractional timestamp and assert the real returning arrival.

## Finding 2: Critical: A return is permanently lost if it is already stale at the next watch pass
Recommendation: fix now

The third Done when line, “When data arrives again it records `state: "back"` once and sends nothing,” does not hold when the watch misses the healthy interval. In `src/server/phoneWatch.ts:55-74`, recovery reconciliation runs only if the newest upload is less than two hours old. Otherwise lines 76-84 insert another quiet observation without closing the previous silence.

Reproduced with an arrival at `2026-11-21T19:00Z`, a quiet-recording pass at `21:05Z`, a returning arrival at `23:00Z`, and the next pass at `2026-11-22T01:05Z`. The history contains two quiet observations and no back observation, although the database contains the return. This can happen when LoR restarts after an upload and remains down for over two hours. Once the new quiet row is latest, subsequent recovery only closes that row; the older return is never recorded.

Reconcile the previous silence against arrivals after its boundary before deciding whether the current upload is itself stale. Then record the newer quiet episode if needed. Add a database test that skips the healthy watch interval and verifies one back row for the old silence, one quiet row for the new silence, and no recovery message.
