---
schema: atelier.review
schema_version: 3
round: 2
commit: 999eaac60c180ddbc2fa3e4f2a6efda0a3ab467c
reviewers:
- thread:delegated-task:command%3Amcp%3A193b45ef-8a7d-4faf-b928-9a8690af12ca%3Adelegate-task%3Ae8d4c3a4-de9a-458d-817a-5e922ee3020f
model: gpt-6.1-sol
verdict: approve
created_at: 2026-12-01T07:27:05.492443657Z
---

## Summary

Complexity: high. The watch maintains durable silence, recovery and message-attempt state in observations.
Value: high. The owner requested an alert for phone outages that otherwise go unnoticed for days.
Risk of merging: medium. It sends an automatic WhatsApp message, bounded by mark-before-send and a daily cap.

The value warrants this implementation's size. I checked the changes from 5505a5a5275d46ab35987c55f579be65b6dc4170 to 999eaac60c180ddbc2fa3e4f2a6efda0a3ab467c, both carried findings, and the final watch against every Done when line. I also read the observation writer, scheduler, registry, status path, channel send path, waking-window helpers and spec changes.

Validation in this checkout: `node_modules/.bin/tsc --noEmit` passed; `node_modules/.bin/vitest run` passed all 235 tests in 28 files; `node_modules/.bin/vitest run --config vitest.db.config.ts` passed all 164 tests in 20 files, including all nine watch tests. These are the binaries behind the required pnpm scripts, used directly because this worktree links node_modules as the Report explains. The database suite explicitly targeted life_on_rails_test. `git diff --check` passed.

An independent probe against life_on_rails_test combined microsecond-precision arrivals with a watch pass delayed until the return was stale. It produced two quiet observations and exactly one back observation at the first real returning arrival, and another pass added nothing. The probe rolled its transaction back and used the channel off with a port that rejects any unexpected call. A separate `getStatus()` call listed phone_watch with schedule every 300s while the channel was off. No production data changed and no real message was sent. Deployment and actual WhatsApp delivery were not exercised.

Both carried findings are fixed. No new findings.

## Finding 1: Important: PostgreSQL timestamp precision makes the recovery point to the old upload
Recommendation: fix now
Was: 1-wzbu.1
Response: fixed in e3b247a9
Now: fixed

The recovery query truncates ingested_at to milliseconds before comparing it with the serialized boundary, so the upload that began the silence cannot match. The new six-digit timestamp regression and the independent combined probe both select the first actual returning upload.

## Finding 2: Critical: A return is permanently lost if it is already stale at the next watch pass
Recommendation: fix now
Was: 1-wzbu.2
Response: fixed in e3b247a9
Now: fixed

Recovery is reconciled before checking whether the newest arrival is stale. The new missed-interval regression and the independent combined probe both record the old silence's return once and then record the new quiet episode without sending a recovery message.
