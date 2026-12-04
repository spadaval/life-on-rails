---
schema: atelier.review
schema_version: 3
round: 1
commit: 5c54071d3a079a59127bf643d9bf62ecc1e1172c
reviewers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A23ddf383-156c-4241-8338-3b7f9c40045b
model: gpt-6.2-astra
verdict: changes
created_at: 2026-12-04T06:27:18.683533163Z
---

## Summary

The unified screen, redirect, additive migration and API/CLI wiring are in place. I read the changes against main, reran typecheck, 263 unit tests and 163 database tests in a clean checkout at the reviewed SHA, and checked the saved verify-lor Goals log for redirect, quick-add, card and responsive checks. I did not rerun the browser suite. I independently called `getProjectCards` with a project whose only task is waiting and reproduced finding 1.

- Complexity is high. The change introduces canonical project state shared by the browser, API and CLI.
- Value is high. Project cards and one-offs deliver the mission's unified workspace.
- Merge risk is high. An action on an open card can silently overwrite the agent's more recent work.

## Finding 1: Critical: A waiting task becomes the next action when the project has no active tasks
Recommendation: fix now

The second Done when line requires the top active task as the fallback. In `src/server/graph.ts:155`, the card takes the first entry from a list that includes waiting tasks. With a single waiting task and no written step, the result was `next_step: { text: "Waiting for the reply", from: "task", task_id: "t" }`. The UI offers to complete it. Keep waiting tasks visible in the open-task list and select only an active task for the fallback. Cover a project with only waiting tasks.

## Finding 2: Important: A stale checkbox completes the wrong written step
Recommendation: fix now

In `src/routes/goals.tsx:402` the checkbox sends only the project ID. If the owner sees step A and the agent replaces it with B before the click, `completeNextStep` in `src/server/intents.ts:214` reads B, moves B to Last and clears Next. The notice still tells the owner that A was completed. Pass the displayed step or its revision and perform the check and move in one conditional database update. Exercise the stale-click case and verify that B and the previous Last both survive.

## Finding 3: Important: Editing one sentence can undo another writer's change to the other sentence
Recommendation: fix now

In `src/routes/goals.tsx:528`, Save submits both strings from when the editor was opened. Open Edit, change Last, let the CLI set Next, then save. The owner silently restores the old Next. Send only fields actually edited and ensure the database update preserves omitted fields at write time. In `src/server/intents.ts:198`, the current implementation writes both summaries from an earlier read even for a one-field patch. Check that an independent Next edit survives a Last-only save.

## Finding 4: Important: A failed save discards the owner's draft
Recommendation: fix now

In `src/routes/goals.tsx:83`, the write helper catches the error and resolves. The card editor at line 528 therefore closes on a failed save, discarding the typed summaries. The inline add form also clears the task title before its request succeeds. Keep the error notice and the draft available for correction or resubmission. Verify with a rejected save and a rejected add.
