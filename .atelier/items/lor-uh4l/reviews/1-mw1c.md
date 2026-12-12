---
schema: atelier.review
schema_version: 3
round: 1
commit: 9ec2958ef1dd67db469abd2d70f2689f286e5c77
reviewers:
- thread:delegated-task:command%3Amcp%3A2e96bef0-98d7-4c0e-843a-ec3a7694911d%3Adelegate-task%3A1e338e29-8a25-408c-96b9-6800805a134f
model: gpt-6.1-sol
verdict: changes
created_at: 2026-12-12T22:57:52.769736915Z
---

## Summary

- Complexity: high. This adds a task-management surface and a search/action contract shared by the dashboard, server and Kotlin launcher.
- Value: high. Batch changes and finding an existing task or activity directly support the mission's low-bookkeeping outcome. The scope is worth keeping once the normal-use failures below are fixed.
- Risk of merging it: high. Partial date entry silently changes an entire selection to the wrong year, capture loses task modifiers, and the launcher can confirm a habit log that failed.

Reviewed the complete diff from main to 9ec2958ef1dd67db469abd2d70f2689f286e5c77, its callers and write helpers, the acceptance criteria, the product spec and the Report. Independently ran `pnpm typecheck`, `pnpm test` (309 passing) and `pnpm test:db` (223 passing). Checked the existing web script and launcher screenshots, including the two final fixes. The default Goals entry, explicit action buttons and read-only search paths have the intended shape; typing in search does not invoke the write paths.

Used the existing verified test server at 127.0.0.1:3857 and `life_on_rails_test` for focused Chrome checks of bulk date entry, Waiting at 412 px, Later assignment and the For filter. Ran additional direct server/database reproductions for capture modifiers and action filtering. Each reproduction's own rows were removed afterward. Screenshots are in `/tmp/lor-verify/life-on-rails-lor-uh4l/review-1/` (`date-partial-year.png`, `waiting-412.png`, `later-assign.png`, `for-blocks.png`). No production data or running-service assets were changed. I did not independently rebuild Android, rerun Gradle tests or drive an emulator; the launcher failure finding below follows the actual asynchronous writer and its error consumer.

## Finding 1: Important: Bulk date entry saves the first year digit across the selection
Recommendation: fix now

`src/components/ManageTasks.tsx:317` writes on every native date input change. Chrome emits a valid value as soon as the first year digit is entered. Selecting two tasks and typing 12/18/2026 emitted `0002-12-18` after the first `2`; the server saved **1902-12-18 on both tasks**, announced “Rescheduled: 2 tasks.” and removed the toolbar through `setPicked(new Set())` at line 83. The owner cannot finish the date. This was reproduced on the real test page, with the saved dates read back from Postgres; `date-partial-year.png` shows the result.

Keep date entry as a draft until the owner applies the completed date. A date guard or a delay would hide the cause and still leave intermediate changes or the selection disappearing during entry. Protect the keyboard path with a check that entering the year does not write intermediate dates and the completed date reaches every selected task.

## Finding 2: Important: Search capture discards assignment and waiting modifiers
Recommendation: fix now

`src/server/find.ts:101` parses the full Quick Add grammar, which removes `@agent` and recognized `@Person` tokens from `parsed.title`, but the capture at line 104 carries neither `parsed.assignee` nor `parsed.waitingOnId`. Both `src/routes/search.tsx:149` and the launcher/device capture path then save the stripped title as an active owner task.

Reproduced `add Review arrange repair @agent tomorrow`: the capture had title “Review arrange repair” and the saved task had `assignee=owner`. With an existing ReviewTestAlice entity, `add Review chase reply @ReviewTestAlice tomorrow` likewise removed the name and saved `waiting_on_entity_id=null`, `status=active`. The same input works in the existing Quick Add route, which preserves both fields. This silently loses what the owner wrote on both new surfaces. Preserve the parsed meanings through preview and save, or keep unsupported modifiers verbatim instead of consuming them. Cover both modifiers in server and launcher contract checks.

## Finding 3: Important: Unrelated search hits can hide every match for the requested action
Recommendation: fix now

`src/server/find.ts:56` takes the top `limit * 2` mixed results before lines 86-89 filter for Start or Log. A matching actionable intent beyond that prefix is never considered, so the reply incorrectly says nothing can take the requested action.

Reproduced with an active project “ReviewNeedle district renovation” and 20 people named “ReviewNeedle 00” through “ReviewNeedle 19”. `find(sql, "start ReviewNeedle", {limit: 8})`, the launcher's limit, returned eight people and `fits=false`; the same query with limit 40 found the project and `fits=true`. Common terms also accumulate completed tasks and notes, so this is a normal growing-data failure. Apply action eligibility before the result limit, while keeping the existing fallback to other results when no eligible match exists. Raising the fixed overfetch factor cannot establish that there are no eligible matches. Add coverage with more ineligible hits than the current prefix holds.

## Finding 4: Important: Launcher Log announces success even when nothing was logged
Recommendation: fix now

`android/app/src/main/java/com/spadaval/lor/home/HomeActivity.kt:672` calls `writes.habit(...)` and immediately says “Logged …”. `LorWrites.habit` (`android/app/src/main/java/com/spadaval/lor/lor/LorWrites.kt:46`) returns before its process-scope network call finishes; failures only populate `writes.failures[id]`. `LorHitRow` in `android/homecore/src/commonMain/kotlin/com/spadaval/lor/home/SearchRows.kt:236` consumes neither that error nor pending state. If connectivity drops after search loaded, the owner sees a successful log confirmation while no commitment was saved. The same success message also appears when the writer skips a second tap because that habit is already busy.

Have this action observe the writer's completion and show its failure or actual success, as the adjacent Start branch does. Disable or otherwise represent the pending action, and verify a rejected habit write produces no success confirmation and leaves a visible error. Keep using the process-owned writer so leaving the drawer cannot cancel the request.

## Finding 5: Important: Waiting metadata makes task titles unreadable on a narrow dashboard
Recommendation: fix now

In `src/components/ManageTasks.tsx:291`, all metadata is `shrink-0`, including the entire “waiting on <name>” label plus a reserved 68 px date column even without a due date. At 412 px, a task waiting on “Review Alexandra Montgomery” squeezed “Review waiting narrow row” into roughly one character per line and made the single row 443 px tall. `waiting-412.png` records the actual page. There is no horizontal overflow, so a width-only check misses this.

Let the metadata wrap below the title or otherwise give the title usable width at phone sizes. Check a waiting task with a person's full name and a due date, and the same list with its task panel open, so the new task-management view remains readable where the dashboard is already used.

## Finding 6: Important: Later offers an assignment action that always fails
Recommendation: fix now

`src/components/ManageTasks.tsx:331` offers Give to the agent for every view except Done and With the agent, including Later. The bulk handler calls `queueTask`, which only accepts active or waiting tasks (`src/server/intents.ts:331`). Selecting a Later task and pressing the offered button produced “this task is later” and left it unchanged; `later-assign.png` records this. Paused tasks in that view fail too.

Only offer the action for task states it can take, or implement an explicit, accurate bring-back-and-queue action. Do not leave an ordinary toolbar choice guaranteed to fail for every row in its view.

## Finding 7: Useful: For follows dependency links as though they counted toward the selected goal
Recommendation: defer

`src/components/ManageTasks.tsx:54` walks every `GraphNode.parents` entry. The graph includes `blocks` and `derived_from` links as well as `measures`, but the filter is documented as tasks counting toward the selected goal or project. A task linked to a project only by `blocks` appeared when For selected that project; `for-blocks.png` records this. Restrict ancestry for this filter to `kind === "measures"`. This is lower urgency because these dependency links are not created by the normal dashboard forms, but they are supported by the agent's API.

## Finding 8: Useful: Last 7 days uses UTC dates instead of the owner's local days
Recommendation: defer

`src/shared/manageTasks.ts:83` slices the UTC timestamp to a date before comparing it with the owner's local today. For today 2026-12-12 in America/New_York, a task last changed at `2026-12-06T04:00:00Z` (December 5 at 23:00 locally) passes this filter, although its local day is outside December 6-12. The comment acknowledges the approximation, but the control presents an exact seven-day filter. Convert the timestamps using `localYmd` and the configured zone, as the project's other local-day logic does, and cover a boundary near midnight.
