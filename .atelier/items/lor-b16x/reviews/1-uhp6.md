---
schema: atelier.review
schema_version: 3
round: 1
commit: 5db4dd2129564230aa3d8a239bdb43d01f907468
reviewers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A3706d61c-97e0-4b92-8cb1-89ac83d6944a
model: claude-fable-5-2
verdict: conditional
created_at: 2026-12-04T06:46:22.206248797Z
---

## Summary

<!-- What you checked and how, and what you could not check. -->
I read the whole diff (`git diff main...5db4dd21`, 186 lines outside `.atelier`) and the code around it: `gridFinger` and `LauncherPages.nextMove`, `LorReads.hold/refresh`, `updatePage`'s append path, `queueTask`/`claimTask`, and the manifest.

What I ran at 5db4dd21:

- `pnpm test`: 263 passed. `pnpm test:db`: 166 passed, including the two new `launcher capture` tests.
- `pnpm typecheck`: fails in this fresh worktree with 77 errors because `src/routeTree.gen.ts` is not generated (the known problem, item lor-iurl). With the main checkout's generated file copied in, it passes.
- `android/boat-build.sh` with its default tasks: `BUILD SUCCESSFUL`. Its reports include the new `onlyDraggingDownOnAHomePageOpensTheShade` under both `testAndroidHostTest` and `wasmJsNodeTest`, with no failing suite. I did not also run the capped local `:homecore:wasmJsNodeTest`; boat ran the same task.

What I checked by reading:

- The shade opens only when the current cell is a Home page (`Panel.Stack`) and the finger goes down (`Way.UP`). Before this change `nextMove(Way.UP)` was null there, so no existing move is displaced. A scrolling block still takes the swipe first, the drawer's own swipe down is untouched (its cell is not a Stack), and a swipe that starts in the status bar is still left to Android.
- `Ask agent` sets `assignee = 'agent'` and `queued_at`, which is what `nextQueuedTask` picks up, the same state `queueTask` leaves.
- `Note to inbox` appends to the seeded `inbox` page through `updatePage`, which needs no base version when appending.
- `/device/capture` sits under `/device/*`, so both proxied listeners and the phone's Service Token reach it with no access change.
- `HomeActivity` handles fold and rotation as config changes, so the capture dialog's unsaved `sending` flag cannot be lost mid-send.

What I did not check myself: the emulator. I read the author's evidence in `/tmp/lor-b16x-evidence/` instead. `shade.png` shows the shade open, `panel.png` and `panel.txt` show Quick capture, Needs you with a LoR flag, Today and Next actions on the default left panel, `menu.txt` shows the three capture choices, and `writes.txt` shows an owner task, a queued agent task and inbox version 2 in the test database. `crash-logcat.txt` is scrcpy failing to start, not the app.

## Finding 1: The spec and two comments still say only the `lor` panel reads the task and people lists
Recommendation: fix now
`AgentPage.kt:21` now holds the reader with `lists = true`, so the agent page reads `/device/tasks` and `/device/people` once a minute while it is on screen. Three places still say otherwise: `docs/v2-product-engineering-spec.md:487` ("`/device/tasks` and `/device/people` once a minute only while the `lor` panel is"), `AgentModel.kt:85` ("when [lists] (the `lor` panel)") and `LorReads.kt:26` ("`hold(lists = true)`, the `lor` panel"). The same change added the agent page's Next actions to the spec three lines lower, so the spec now contradicts itself.

Accepted outcome: all three say the agent page holds the lists too. The diff shows it; no further review needed.

## Finding 2: The device check never showed a T3 card in Needs you
Recommendation: no action
T3 was unpaired on the emulator, so the panel shows the LoR flag and "T3 isn't connected, so its approvals aren't here." The combining of T3 and LoR in `NeedsYou` is code this change moved up the column but did not edit, so I accept the first Done when line on that reading. The emulator was also boat's, not the Mac's, which AGENTS.md allows as the fallback.

## Finding 3: The agent page now reads `/device/people`, which it does not show
Recommendation: no action
`lists = true` asks for tasks and people together (`LorReads.hold`). The agent page uses only the tasks. It is one extra small read a minute while the page is on screen; splitting the flag is not worth it unless the read is felt.

## Finding 4: A long capture becomes a task title of up to 8000 characters
Recommendation: no action
`deviceCapture` puts the whole text in `intent.title` for Task and Ask agent. A long request to the agent will show as a very long row in Next actions and the agent queue. Nothing breaks; worth splitting into title and description only if long requests turn out to be common.
