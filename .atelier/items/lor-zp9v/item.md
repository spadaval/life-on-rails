---
schema: atelier.item
schema_version: 3
id: lor-zp9v
title: Verify LoR on the emulator when the existing app has a different signing key
status: open
mission: null
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-18T04:54:03.895Z
---

## Goal

Verify a new launcher build on the Mac test emulator without losing the installed app's data. On 18 December, the build for lor-69f1 passed its Mac tests and shared launcher checks. The install on T3_Phone_API35 then failed with INSTALL_FAILED_UPDATE_INCOMPATIBLE. Android reported a signature mismatch for com.spadaval.lor. No native interaction could be verified. This also matters to lor-gehy.

## Done when

- [ ] The verification tool recognizes incompatible signing certificates before changing device state and explains the safe path to a test install. A regression test covers compatible and incompatible identities.
- [ ] A debug build can be checked against the isolated LoR test service on an emulator with the original installation and its data preserved. Record which build and package ran. Verify that My Day opens and that a pending approval on Agent offers Review in T3.
- [ ] A failed preflight leaves network settings and existing sessions untouched. An install failure after setup has a documented way to restore the test environment without exposing the app to live data.

## Scope

Use the supported emulator workflow and a test database. Keep the existing package, its data and all signing keys intact. No owner phone, production service or approval submission.
