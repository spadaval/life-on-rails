---
schema: atelier.review
schema_version: 3
round: 2
commit: dd487ea5cfb3163a282d12cfa7763c13df694565
reviewers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A7226c0ad-2a05-49ae-bb8b-52bfffffbf96
model: gpt-6.2-astra
verdict: approve
created_at: 2026-12-04T07:05:15.231954159Z
---

## Summary

All four Round 1 findings are fixed in the submission at `dd487ea5`. I checked the changes since the first review and found no new regression.

- The picker renders its search field and category buttons together after the options load. The Today browser flow passed the four-category order and focus assertions and finished with no browser errors. Its log is at `/tmp/syp7-bcmh-screen/today.log`.
- The aggregation preserves a full 60-second timer and a ten-second slice at the window boundary. Today and Goals format both as positive time and reserve “No data yet” for an empty week.
- A linked habit completion and then a metric entry each advance the goal’s last-touched timestamp while its half-hour total stays the same.
- Distinct unmapped direct WhatsApp chats group by chat ID. SMS and WhatsApp to the same known number still count together.

All 274 unit tests and 173 database tests passed. Two initial database runs overlapped during seed setup. I reran the suite on its own after the browser flow. TypeScript passed in verify-lor’s build copy with its generated route tree.

## Finding 1: Critical: The Today screen check reads timer categories before they load
Recommendation: fix now
Was: 1-2eub.1
Response: fixed in a6f24150 — wait for the timer picker's loaded search input (`search.waitFor()`) before reading `[data-category]` buttons and checking focus, keeping the exact `["work", "sleep", "leisure", "admin"]` order check.
Now: fixed
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 2: Critical: A positive weekly commitment can display as “No data yet” or “0h”
Recommendation: fix now
Was: 1-2eub.2
Response: fixed in a6f24150 — keep `hoursByIntent` unrounded so any positive committed duration stays `> 0`, format sub-`0.05h` positive durations as `<0.1h` via `weekHoursLabel` on Today and Goals (and `<0.01` in `weekLine`), and added unit + DB tests for a 60s timer, a 10s window-boundary slice, and an empty week.
Now: fixed
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 3: Important: Logging a linked habit leaves the goal’s last-touched date stale
Recommendation: fix now
Was: 1-2eub.3
Response: fixed in a6f24150 — include `habit_completion` and `metric_value` in `lastTouched` while keeping weekly hours restricted to `time_spent`, with a DB test proving a newer habit completion and metric entry supersede an older timer without changing `week_hours`.
Now: fixed
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->

## Finding 4: Important: Distinct WhatsApp chats can appear as one person
Recommendation: fix now
Was: 1-2eub.4
Response: fixed in a6f24150 — fall back to `payload->>'chat'` (and `o.id::text`) when `o.parties[1]` is absent in `habitEvidence.ts`, describe counts as `chats` when unresolved `@lid` chats are present, preserve SMS+WhatsApp deduplication for known recipients, and added unit + DB tests for distinct unmapped `@lid` chats.
Now: fixed
<!-- Set Now: to fixed, withdrawn or kept. To keep it for later work instead, set Recommendation: to defer or no action and add a line that says why. -->
