---
schema: atelier.review
schema_version: 3
round: 2
commit: d50a7588f0cdd8b542218b8f9ee7b79acf00f9ae
reviewers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3Ae8da1c1a-9864-474a-83b3-e04fcaed809f
model: gpt-6.2-astra
verdict: changes
created_at: 2026-12-04T06:32:33.393467721Z
---

## Summary

All four project-card database tests passed against a temporary checkout of the reviewed commit. I traced the checkbox through the server function to the conditional UPDATE. I exercised the actual StepFields and AddTask submit handlers with controlled props, hook state and promises. The rejected writes kept both drafts, but a refreshed project still triggered a stale write, and two submissions created two tasks. I did not run the full screen flow or the full test suite in this round.

## Finding 1: Critical: A waiting task becomes the next action when the project has no active tasks
Recommendation: fix now
Was: 1-3lqw.1
Response: fixed in 2f729a40
Now: fixed

The waiting-only database case kept the task in the list and returned no next step.

## Finding 2: Important: A stale checkbox completes the wrong written step
Recommendation: fix now
Was: 1-3lqw.2
Response: fixed in 2f729a40
Now: fixed

The database test refused A after Next became B, preserved Last and B, and completed B on a matching click.

## Finding 3: Important: Editing one sentence can undo another writer's change to the other sentence
Recommendation: fix now
Was: 1-3lqw.3
Response: fixed in 2f729a40
Now: kept

The SQL now preserves omitted fields, but StepFields at src/routes/goals.tsx:533 compares the draft with the latest props. I opened with Next A, edited only Last, and supplied refreshed project props with Next B, as happens when another action invalidates the route. Saving submitted both the edited Last and stale Next A. Track edits independently of loader refreshes. Verify that refreshing an open form and then saving only Last leaves B in place.

## Finding 4: Important: A failed save discards the owner's draft
Recommendation: fix now
Was: 1-3lqw.4
Response: fixed in 2f729a40
Now: fixed

Both rejected submissions preserved their input, and the rejected summary save left the editor open.


## Finding 5: Important: Pressing Enter twice can create two tasks

Recommendation: fix now

At src/routes/goals.tsx:496 the title now stays populated while the request and route reload run. Submitting twice before the first promise settled invoked saveIntentFn twice with the same title. Typing a second title before the first response also lost that new draft when the success handler cleared it. Guard submission while the first create is pending and preserve any text the owner can edit during that interval. Verify that two submissions before resolution create one task and a rejected request still permits a retry.
