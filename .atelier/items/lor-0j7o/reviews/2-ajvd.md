---
schema: atelier.review
schema_version: 3
round: 2
commit: c6cbc75ff6cf22c0d8e265002b7a9b08c383c360
reviewers:
- thread:delegated-task:command%3Amcp%3A00d4ce7f-1b50-4718-bb2b-5c317f354b8b%3Adelegate-task%3A2e6f276d-0cd2-48b4-8b3e-64d16199dcb0
model: gpt-6.1-sol
verdict: approve
created_at: 2026-12-12T23:45:21.470339068Z
---

## Summary

All three carried findings are fixed. No new blocking findings.

I reviewed the changes from `394fa2000d8fccbc1468326ce5fa33141a970e0e` through `c6cbc75ff6cf22c0d8e265002b7a9b08c383c360`: the counted-time query, both weeks' movement and written progress, the shared last-progress facts, the outcomes renderer, the regression tests, and the report and spec updates. This round leaves the earlier review's sizing and untouched requirements in place.

I independently ran `pnpm typecheck` (passed), `pnpm test tests/review/review.test.ts` (14 passed), `pnpm test:db tests/db/review.test.ts` (9 passed), and `git diff --check` over the reviewed changes (passed). The database regressions cover met and partly met targets when either recent week is open, written progress without a time or task commitment and its parent goal, and previous-week owner and agent task outcomes without hours.

I reran `/tmp/lor-0j7o-review-cases.mts`, the first review's original reproductions, against `life_on_rails_test`; the results now show the corrected suggestions and movement. Additional assertions in a transaction that was rolled back verified that completing a written next step makes that project win the latest-progress suggestion, excludes its project and parent goal from Quiet, adds no counted hours, and places progress at local Monday midnight in the correct week for both project and goal.

I inspected the supplied round-2 web logs and `5-phone.png` and `moved-last-week.png`. The phone image shows previous-week outcomes explicitly labelled "The week before" under the project and goal; the flow log records no browser errors and zero horizontal overflow at 412px. I did not independently drive a browser or emulator, repeat the Android build, or rerun the full suites. Those unaffected checks retain the first review's assessment. I did not deploy or touch the real database.

## Finding 1: Important: Last week's next steps discard this week's counted hours
Recommendation: fix now
Was: 1-d7r1.1
Response: fixed in 2f8103c42124b985475cd703524bba2a3b1a00a3
Now: fixed

The counted-time query now loads through now, while each total and pattern calculation still clips spans to its own bounds. Suggestions receive the current calendar week and its actual hours even when last week is open. The regression passes for a met target and a partly met target and checks the explanation's 3h; the original 8h reproduction no longer offers a behind-target step from last week's review.

## Finding 2: Important: Completing a written next action is invisible to project progress
Recommendation: fix now
Was: 1-d7r1.2
Response: fixed in 2f8103c42124b985475cd703524bba2a3b1a00a3
Now: fixed

Dated project summaries now appear in `noted` or `prev_noted`, propagate to the parent goal, and update the last-progress map shared by Quiet and next-step selection. The database test and additional assertions verify movement, both weeks, goal aggregation, Quiet and ranking without creating counted hours.

## Finding 3: Important: Projects with only previous-week task outcomes disappear from the comparison
Recommendation: fix now
Was: 1-d7r1.3
Response: fixed in 2f8103c42124b985475cd703524bba2a3b1a00a3
Now: fixed

Movement now keeps outcomes from either week and returns previous-week task completions separately as `prev_done`. The renderer identifies their week and retains each task's agent marker. The regression passes with owner and agent completions only in the previous week and no counted time, and the supplied phone image confirms the week label is visible.
