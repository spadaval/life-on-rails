---
schema: atelier.item
schema_version: 3
id: lor-kd3j
title: 'Phase 3b-3: T3 Live Update notification Approve and Deny action buttons'
status: open
mission: lor-5soc
labels:
- reset
- phase-3
- launcher
priority: medium
blocked_by:
- lor-0mxp
implementers: []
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
