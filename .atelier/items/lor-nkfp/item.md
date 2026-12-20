---
schema: atelier.item
schema_version: 3
id: lor-nkfp
title: Prove one saved inbox entry across phone death, a server restart and an offline restore
status: building
mission: lor-7oif
labels: []
priority: medium
blocked_by:
- lor-o0yw
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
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

- [ ] Run the isolated test APK through a test-only loopback proxy. Drop a
  committed reply with the sheet still open, then retry. Repeat with
  process loss. Count calls, operation IDs and appends, preserving later
  drafts. Verify no automatic send, the original receipt after restart and
  a distinct second save.
- [ ] Restore a matched set offline and resolve the original acceptance.
  Compare operational rows. Repeat from an earlier set with missing
  evidence. Prove an actual pre-change router rejects this protocol without
  writing anything. Keep the source service offline during restore.
- [ ] Provide repeatable instructions and evidence for all success
  criteria. Distinguish device, browser, mocked transport, server and
  database checks. Report the old-client and physical-device limits.

## Scope

Own the [cross-process verification](../../missions/lor-7oif/decisions.md#verification-spans-the-two-processes)
and recovery instructions. Use the separate test package
and isolated storage. No personal settings,
notification delivery or in-place downgrade. Leave the emulator's
existing accounts and apps untouched.
