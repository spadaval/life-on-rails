---
schema: atelier.review
schema_version: 3
round: 1
commit: b612b3fdddafac23ec8b290b242ad570de0dcaeb
reviewers:
- thread:delegated-task:command%3Amcp%3Ac23b7211-f5b0-498d-a922-cc15506ae2bf%3Adelegate-task%3A858f3f46-35f5-4ed4-b008-5f0a80963ed0
model: null
verdict: approve
created_at: 2026-12-18T03:22:45.823Z
---

## Summary

Reviewed the full diff `main...b612b3fdddafac23ec8b290b242ad570de0dcaeb` (24 code/test/fixture files + `item.md`) against the Goal, Ready-for-review checklist, Scope, and server contracts (`src/server/device.ts`, `src/server/graph.ts`, `src/server/nextAction.ts`), plus surrounding Android and homecore code (`MainActivity.kt`, `PanelBuild.kt`, `T3Connection.kt`, `Commands.kt`, `LorReads.kt`, `LiveTurns.kt`, `AssistantView.kt`, `ServiceState.kt`, `LabPanels.kt`, `AppScreens.kt`).

- **My Day & Today personal separation:** Confirmed `AssistantSummaryCard` and `attentionCount` are removed so neither surface previews Assistant's work queue or message bodies. My Day keeps a one-tap `Inbox` pill (with count only when `LorUi.unreadMessages > 0`, gated on `assistant.current && assistant.state == ServiceState.Ready`) that launches `MainActivity.openAssistant(context, inbox = true)`; Today keeps the bottom `Assistant` tab lit only by current unread messages and opening Inbox when unread messages exist. Confirmed `myDayTasks` excludes delegated tasks (`agent` or in `agentQueue`) from both open rows and `doneToday`, tracks optimistic completions/reopens and `LorWrites.Held.tasks` assignment changes (`QUEUE`/`UNQUEUE`), drops misleading counts past the server's 100-task cap, and preserves exclusive `Needs you` ownership for explicitly flagged tasks. Confirmed `ContextCard` filters delegated or unverified `nextStep` tasks via `personalNext` and collapses project open work and T3 threads under `Show project details` / `Hide project details`.
- **Agent request triage & identity:** Confirmed `AgentQueue.Sections` separates live pending requests from recent failures and suppresses the pending count when `!t3.live || !t3.loaded` (`Last known requests`, with approval/answer buttons disabled). Confirmed `Shell.row` drops stale blocking requests on ended turns (`cancelled`, `interrupted`, `completed`, `failed`) before roll-up while preserving live `activityRunStatus` runs, so dead parent turns no longer mask live child requests. Confirmed `Shell.rolledUp` populates `PendingRequest.Source(title, project, sideChat)` without altering `request.threadId` or `requestId`, `T3Card` displays the child's actual project, title, parent context and multi-request count while keeping action targets intact, `T3QueueCard` uses `minTextWidth = 150.dp` and `"Approve once"`, `Delegated in LoR` handles the 10-item queue cap honestly, and `ThreadChoice.status` clears `"Waiting..."` to `"Updating…"` (or the next unanswered request kind) immediately after a response succeeds.
- **Verification:** Independently ran `android/mac-build.sh` with default tasks on `mac` (`BUILD SUCCESSFUL`). Verified exact XML test results: 176/176 `app` debug unit tests, 176/176 `app` release unit tests, 353/353 `homecore` Android host tests (including `FixtureCatalogueTest`), and 351/351 `homecore` Wasm Node tests — 0 failures, 0 errors, 0 skipped. Checked scope: no backend, pairing, layout migration, live service, or device changes.
- **Not checked:** Did not run a Playwright browser capture from this worktree (no `node_modules` installed here) or launch on an emulator/device; visual checks rely on code inspection of layout/widths (`LabScreen` cover 480 dp / inner 875 dp, `BesideOrUnder`, `Kit.Pill`, `Kit.More`) and the lab evidence recorded in the item report.

### Size and Verdict

- **Complexity:** medium — touches both `android/app` and `android/homecore` across personal day views, T3 shell roll-up, queue/thread views, optimistic writes, and lab fixtures, without introducing new storage, backend, or protocol layers.
- **Value:** high — directly delivers the Goal on both primary launcher/app flows (calm personal My Day/Today and clear, target-preserving T3 triage on Agent).
- **Risk of merging it:** low — UI and client-side state only, preserves all existing RPC targets and layout storage, and is thoroughly covered by 1,056 passing unit tests across JVM and Wasm.

The value clearly outweighs the cost and risk; the change is tightly scoped, clean, and meets every Ready-for-review criterion with no findings.
