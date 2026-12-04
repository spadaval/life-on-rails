---
schema: atelier.item
schema_version: 3
id: lor-kd3j
title: 'Phase 3b-3: T3 Live Update notification Approve and Deny action buttons'
status: building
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

- [ ] T3 Live Update notifications include `Approve` and `Deny` `Notification.Action` buttons when a T3 approval is pending.
- [ ] Tapping `Approve` or `Deny` dispatches the corresponding T3 RPC response via a `BroadcastReceiver` / service and updates or dismisses the notification cleanly.
- [ ] Unit tests cover action intent handling and RPC dispatch; `android/boat-build.sh` and emulator verification on `T3_Phone_API35` pass.

## Scope

In: `android/app/src/main/java/com/spadaval/lor/{live/,t3/,agent/}`, `android/app/src/main/AndroidManifest.xml`, `android/app/src/test/`.
Out: Launcher/Settings changes (`lor-0mxp`, `lor-b16x`), real Fold install (`lor-ancv`).
