---
schema: atelier.review
schema_version: 3
round: 1
commit: 490d6525f0a2c080c8f053203646599f944972e3
reviewers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A69f96777-67fe-4519-90f2-cba6b12ff95b
model: claude-fable-5-2
verdict: conditional
created_at: 2026-12-04T06:26:34.152374456Z
---

## Summary

I read the whole diff (`ApprovalReceiver.kt`, `LiveTurns.kt`, `LiveUpdates.kt`, the manifest, the Robolectric dependency and both test files) against `T3Connection`, `Shell`, `Commands.respond`, `LorApp` startup and the agent page's own approval path (`AgentModel.approve`, `CardCalls`, `AgentQueue`).

I rebuilt commit 490d6525 on boat with `android/boat-build.sh . <out> assembleDebug testDebugUnitTest testReleaseUnitTest`. The build succeeded, and both test tasks ran 142 tests with 0 failures and 0 errors, which matches the Report. `ApprovalReceiverTest` (3 tests) and `LiveTurnsTest` (6 tests) are among them.

What holds:

- The buttons appear only when the turn has a pending non-question request. `LiveTurn` equality includes the request, so `LiveUpdates.show` reposts when the request changes and cancels when the turn ends.
- Each `PendingIntent` is immutable, explicit to the unexported receiver, and distinct per thread, request and decision through its data URI. Ids with `/` or spaces survive the URI round trip (tested).
- The receiver re-reads the live shell and sends nothing for a request that is no longer the turn's approval. It answers with the request's own thread id, so a child's request is answered on the child, as the agent page does.
- `setAuthenticationRequired(true)` is available at minSdk 31.
- After process death the receiver waits for `Status.Live`. `LorApp.startServices` starts the connection at once in release and after 1 s in debug, inside the 8 s limit.

Emulator evidence: I read `/tmp/lor-kd3j-boat/approval.png`, `shade.txt`, `shade-after.txt` and `fixture.ts`. The screenshot and the first snapshot show the "Deny fixture" Live Update with Approve and Deny, and the second snapshot shows it gone. That is consistent with the Report. The run was on boat's emulator, the allowed fallback, because the Mac device hub failed.

What I could not check:

- I did not repeat the emulator run. The fixture's log of `accept` and `decline` was not kept, so those two decisions rest on the Report and on the unit test of `dispatch`.
- The fixture stands in for T3, so no real T3 server has answered these commands from this path.
- The emulator has no screen lock, so the unlock prompt on a locked phone was not exercised.

No Done when line asks for more than the mission Outcome, so there is no Shrink finding.

## Finding 1: A second tap sends a second response for the same request
Recommendation: fix now
`ApprovalReceiver.onReceive` (`android/app/src/main/java/com/spadaval/lor/live/ApprovalReceiver.kt:34-52`) keeps no record of a response in flight or already sent. The buttons stay on the notification until the shell's next update arrives, and `ApprovalTap.dispatch` only checks that the request is still in the shell. So a double tap on Approve, or Approve followed by Deny, or a tap here while the agent page's card is sending, dispatches `runtime-request.respond` twice, each with a new `commandId`. `T3Connection`'s own comment says actions are never resent "since a resent command could act twice". The agent page prevents this with `CardCalls` (`busy` and `answered`, `AgentModel.kt:180-208`); the receiver bypasses it. At best T3 refuses the second command and the user sees "Couldn't confirm the T3 response. Check the thread." after a response that worked. At worst a Deny lands after an Approve.

Accepted outcome: for one request id, a tap that arrives while a response is in flight, or after one succeeded, sends no RPC, and a unit test in `ApprovalReceiverTest` shows two taps on the same request producing one `respond` call. Routing the call through the process's `LorApp.cardCalls` (an approval card's key is its request id) would also clear the agent page's card and cover a tap there, but any process-wide guard that meets the outcome is fine. `testDebugUnitTest` in `android/boat-build.sh` is the check.

## Finding 2: The notification does not say what is being approved
Recommendation: defer
The agent page's approval card says "Asks to run a command" or "Asks to run a file change" (`AgentPageView.kt:467`). The Live Update says only "Waiting for your approval" beside the buttons (`LiveTurns.kt:36`), though `turn.approval.kind` is already on the turn. The shell carries nothing more than the kind, so this is one phrase, not the command itself. Filed as a separate item.

## Finding 3: Small notes
Recommendation: no action
- `android/app/build.gradle.kts` gains Robolectric 4.16.1, which is outside the item's stated Scope. The Done when line on action intent tests needs it, and it is test-only. It adds about 9 s to each unit test task on boat.
- `LiveTurn.approval` has no KDoc while every other field has one, and the `LiveTurns` class comment does not state the rule for which request gets buttons (`t.runLive || it.threadId != t.id`). `LiveTurnsTest` asserts `approval` only for the plain case, not for an own request that outlived its run beside a child's request.
- When a thread's only approval is its own and its run has ended, but a side chat's question keeps the turn listed, the chip still says "Approve" with no buttons. The chip's wording comes from `Shell`'s state and predates this change.
