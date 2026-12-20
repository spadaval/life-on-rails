---
schema: atelier.item
schema_version: 3
id: lor-nkfp
title: Prove one saved inbox entry across phone death, a server restart and an offline restore
status: open
mission: lor-7oif
labels: []
priority: medium
blocked_by:
- lor-o0yw
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T09:19:45.364Z
---

## Goal

Prove an actual phone client can recover a committed Note after losing
its response. A second intentional Note must still land separately.
Verify what the backup and older builds can recover.

## Ready for review

- [ ] Run a real test APK against an isolated service and record the steps,
  submission counts and surviving text after process loss. Verify no
  automatic send, correct original receipt after restart, a distinct second
  save and preservation of later drafts.
- [ ] Restore a matched set offline, compare the operational tables and
  resolve the original acceptance. Repeat from an earlier set with missing
  evidence and test rollback to an older endpoint. Keep the earlier writer
  offline.
- [ ] Provide repeatable instructions and evidence for all success
  criteria. Distinguish device, browser, mocked transport, server and
  database checks. Report the old-client and physical-device limits.

## Scope

Own the [cross-process verification](../../missions/lor-7oif/decisions.md#verification-spans-the-two-processes)
and recovery instructions. Use a separate package identity or a
dedicated clean emulator and isolated storage. No personal settings,
notification delivery or in-place downgrade. Leave the emulator's
existing accounts and apps untouched.
