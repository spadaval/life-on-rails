---
schema: atelier.review
schema_version: 3
round: 1
commit: 2722458f974d7bd359127c814da92a1f9afe5731
reviewers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A2a7d65f9-6b40-4a13-8bd0-b4c64f434025
model: gpt-6.2-astra
verdict: changes
created_at: 2026-12-04T06:53:15.644703046Z
---

## Summary

Complexity is medium. The change joins existing time attribution, the goal graph and three observation formats on a single screen.
Value is high. Today is the main place to see where time went and to switch the timer.
Merge risk is medium. The wrong facts reach the dashboard, but the new reads leave the underlying records intact.

I checked the seed, intent pickers, timer transactions, weekly and daily aggregates, observation collectors, and the screen assertions. All 272 unit tests and 170 database tests passed. The web build and typecheck passed after generating the route tree. A fresh checkout initially hit the missing generated route tree tracked in lor-iurl. I inspected the submitted screen logs and ran Verify LoR's Today flow on a fresh build of 2722458f. My run stopped at the timer category assertion, so its later timer steps have only the author's browser evidence and the database tests.

## Finding 1: Critical: The Today screen check reads timer categories before they load
Recommendation: fix now

The last Done when line fails intermittently. My Today run reached the picker and failed with “expected the picker to offer Work, Sleep, Leisure and Admin as what is not a goal; found []” (/tmp/lor-syp7-review-screen/today.log). At scripts/ui-check.mjs:455, allInnerTexts reads the current matches immediately. The dialog it waited for already exists while timerOptionsFn is fetching the options. Wait for the loaded picker content before reading its categories and focus. Retain the assertion on all four names and their order.

## Finding 2: Critical: A positive weekly commitment can display as “No data yet” or “0h”
Recommendation: fix now

The weekly-hours Done when line reserves “No data yet” for zero committed time. src/server/hours.ts rounds the merged total to two decimals before src/routes/index.tsx:571 checks whether any time exists and rounds again for display. A 60-second timer commits and displays as 0h. A timer crossing the start of the seven-day window with ten seconds inside it contributes positive time yet displays “No data yet”. Preserve the distinction before rounding and show a positive duration for both cases. Test both alongside a genuinely empty week.

## Finding 3: Important: Logging a linked habit leaves the goal’s last-touched date stale
Recommendation: fix now

The health seed links a walking habit to its goal with a measures edge. Pressing “Did it” on Today writes a habit_completion on that child. src/server/graph.ts:64 excludes it before traversing the graph, so the goal can still show last week’s date or no date immediately after the owner logs progress. A linked metric entry is excluded the same way. Include these dated commitments when calculating last touched while keeping weekly hours restricted to time_spent. Cover a newer habit completion superseding an older timer.

## Finding 4: Important: Distinct WhatsApp chats can appear as one person
Recommendation: fix now

src/server/habitEvidence.ts:141 groups recipients by first party or title, falling back to the empty string. The WhatsApp importer preserves the chat JID but writes a null title and phone for an unmapped direct @lid. I checked two distinct such JIDs with the test database's observation_parties function and the grouping expression. They produced one grouping key. Use the available chat identity when a person cannot be resolved and describe the count in terms the data supports. Keep the existing case where SMS and WhatsApp messages to the same known recipient count together.
