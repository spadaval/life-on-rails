---
schema: atelier.review
schema_version: 3
round: 1
commit: 785059053cd4f5f71c9038df2f7ce5a5aa4c4eb9
reviewers:
- thread:delegated-task:command%3Amcp%3A39f7c532-f0c1-4fb3-bacf-3491f49e1d59%3Adelegate-task%3A57d0d90e-c606-4c9f-a95f-99b5d22fe690
model: claude-opus-5-5
verdict: approve
created_at: 2026-12-12T07:03:38.407080879Z
---

## Summary

I read the whole diff against main and the code it relies on: `stopRunningBlock` and `closeOpen` in `src/server/attribution/blocks.ts`, `needsOwner` in `src/server/intents.ts`, `openTasks` and `taskRow` in `src/server/graph.ts`, and every reader of the task row's `agent` field (the web Today, `/device/tasks`, and the Android `DeviceLists`, `LorData` and `LorPanelView` filters).

- Stop: `undo` is null only when no block was open, and `after` is null only when `closeOpen` deleted a block under a minute. `stopMessage` maps those to "Timer was already stopped.", "Under a minute. No time saved." and "Stopped. Time saved.", so the three cases come from the server's own result. A short stop keeps its snapshot, so Undo is still offered.
- My Day: `agent` now means `assignee = 'agent'`. The launcher's My Day filters on `!it.agent`, so an owner task the agent created now shows there. The new database test covers creator and assignee separately and after reassignment.
- Today: Due soon takes six open tasks that are neither flagged nor with the agent, keeps the done-today rows, and the "All n tasks" count still counts every open task. Flagged tasks appear once, in Needs you (`needsOwner` lists all flagged tasks, whatever their assignee). Unflagged agent tasks appear once, under "with the agent". Removing `agentTasks` loses nothing, because `openTasks` covers the same active or waiting tasks and has no cap.
- Picker: the backdrop now scrolls, and a failed load says so beside the Close button, which renders whether or not the choices loaded.

What I ran: `pnpm test` (279 passed), `pnpm test:db` (180 passed, the device tests included). `pnpm typecheck` in this worktree fails only on the route tree that has not been generated (the known lor-iurl problem). No error is in a changed file. I ran the verify skill's `today` flow on this commit on the test server: it passed with no browser errors. That run includes the new checks for the 360 by 320 picker, the Due soon contents, and the saved and short Stop messages. The opening screenshot shows Due soon with two tasks and "All 5 tasks", and the flagged and agent tasks only under Needs you.

Not checked: the offline picker message and the two-tab "already stopped" case, which the report says were checked by hand in Chrome. There is no device run. The Android changes are comments only, but the launcher's behaviour changes through the server field.

## Finding 1: Stop from a stale page can stop a timer started elsewhere
Recommendation: defer
Stop sends no block id, and `stopRunningBlock` closes whatever block is open. Suppose another device stops this page's timer and starts a new one. Stop on the stale page then closes the new timer and reports "Stopped. Time saved." The "already stopped" message covers only the case where nothing is running. This was already true before this change, and the Done when line is met for a timer stopped elsewhere. Filed as lor-i4cc.

## Finding 2: Android fixtures still describe agent as the creator
Recommendation: no action
`DeviceListsTest.kt:51` and the `LorRowsTest.kt` fixture still mark the flagged "Pay rent" `agent: true`, the shape from before this change. The server's test now expects `agent: false` for it. The Android tests parse their own JSON, so they still pass. Refresh the fixtures when lor-4h34 removes the full-queue guard.
