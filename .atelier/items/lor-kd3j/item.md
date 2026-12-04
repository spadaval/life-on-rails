---
schema: atelier.item
schema_version: 3
id: lor-kd3j
title: 'Phase 3b-3: T3 Live Update notification Approve and Deny action buttons'
status: approved
mission: lor-5soc
labels:
- reset
- phase-3
- launcher
priority: medium
blocked_by:
- lor-0mxp
implementers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3Aedbd4cc4-ee3a-4d73-b372-988c18c7a1a8
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:10:53.943383724Z
---

## Goal

Add `Approve` and `Deny` action buttons to T3 Live Update notifications on Android, wired directly to T3 RPC so approvals can be handled from the notification shade without opening a full thread.

## Done when

- [x] T3 Live Update notifications include `Approve` and `Deny` `Notification.Action` buttons when a T3 approval is pending.
- [x] Tapping `Approve` or `Deny` dispatches the corresponding T3 RPC response via a `BroadcastReceiver` / service and updates or dismisses the notification cleanly.
- [x] Unit tests cover action intent handling and RPC dispatch; `android/boat-build.sh` and emulator verification on `T3_Phone_API35` pass.

## Scope

In: `android/app/src/main/java/com/spadaval/lor/{live/,t3/,agent/}`, `android/app/src/main/AndroidManifest.xml`, `android/app/src/test/`.
Out: Launcher/Settings changes (`lor-0mxp`, `lor-b16x`), real Fold install (`lor-ancv`).

## Report

A pending approval now has Approve and Deny buttons in its thread's Live Update. Each immutable broadcast identifies the requesting thread, request and decision. The receiver checks the live request before calling the same T3 response RPC as the agent page. Shell updates replace or remove the buttons when the request changes or ends.

Boat built the debug APK and passed all 142 debug and 142 release unit tests. The new tests inspect Android notification actions and their intents, check malformed and stale requests, and verify the decision and target passed to the responder.

On boat’s T3_Phone_API35, two notification-shade taps against an isolated T3 protocol fixture sent `accept` for `Approve-req` and `decline` for `Deny-req`. Each shell removal cleared only the corresponding notification. The device hub reported “The device hub could not complete the request.” The bound agent-device command captured the expanded notification at `/tmp/lor-kd3j-boat/approval.png` and the shade snapshots beside it. The emulator pairing and fixture server were removed after verification.

### Responses

1-1zfw.1: fixed in bf318f2d
