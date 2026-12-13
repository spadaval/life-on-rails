---
schema: atelier.item
schema_version: 3
id: lor-gehy
title: Check lor-c0o2's Goals, habit, suggestion and Home changes in the installed app on an emulator
status: open
mission: null
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-13T00:33:45.186992246Z
---

## Goal

Mission lor-c0o2 closed without its integrated check of the installed Android app, because T3 Code's device tools could not take a screenshot. Two attempts on 2026-12-12 failed the same way: the Mac (`mac`) did not answer SSH, and on boat's T3_Phone_API35 `device_screenshot` returned "The device hub could not complete the request" while logcat showed `ClassNotFoundException: com.genymobile.scrcpy.Server`. Reports: `~/lor-evidence/lor-c0o2/RESULT.md` and `~/lor-evidence/lor-c0o2/native/RESULT.md`, whose table lists every check left.

lor-iwab and lor-uh4l were driven on an emulator in their own items. The app's Goals history and habit log (lor-4gam), the suggestion and running project on My Day and Today (lor-4s3y) and the Weekly review link (lor-0j7o) have only been seen in the browser lab or not at all.

## Done when

- [ ] The device tools take a screenshot of an emulator again, on the Mac or on boat. If the scrcpy failure on boat is still there, it is reported to T3 Code with the logcat lines.
- [ ] A debug build of `main` on an emulator, pointed at the test server, passes the checks listed as not checked in `~/lor-evidence/lor-c0o2/native/RESULT.md`, with native writes confirmed in the test database and pins, section order and Home blocks surviving a force-stop.
- [ ] Each defect found is filed as its own item.

## Scope

Verification only, on the test server and an emulator. No deployment, and nothing on the owner's phone.
