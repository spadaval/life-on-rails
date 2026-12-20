---
schema: atelier.item
schema_version: 3
id: lor-o0yw
title: Recover the same submitted Note when Quick Capture reopens and keep newer typing
status: building
mission: lor-7oif
labels: []
priority: medium
blocked_by:
- lor-i1a0
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A68bc97ea-04db-4871-b0b2-b3b4a6b3d975
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T09:19:22.494Z
---

## Goal

A phone user can distinguish the original submission from later text
and recover it after the app stops. Retrying cannot append twice or
silently change who receives the Note.

## Ready for review

- [ ] Use the published protocol, access gate and common digest vectors.
  Validate limits, device and settings before freezing. Only a matching
  receipt can clear a submission, even if instance_id changed. With missing
  evidence on a new instance require explicit review. Block changed origin,
  label or inbox, redirects and older servers. Never fall back.
- [ ] Retry in the still-open sheet after a dropped response. Verify the
  same bytes and UUID, including when the user changed and undid the text.
  Test a fold, new sheet, failed durable commit, late callback and
  interruption at every storage and send boundary. Reopening alone cannot
  contact the Note endpoint.
- [ ] Exercise the sheet with a separate Note draft and sending state.
  Verify accessible recovery actions, private storage and safe errors. Test
  shared text, mode changes, Task and Ask during a pending Note and a later
  intentional Note. Run Android and shared UI tests on the designated build
  host.
- [ ] Provide an isolated test APK for lor-nkfp. Verify its merged
  manifest, unique ID, loopback-only configuration, absence of Home and
  boot registration and disabled collectors. Check the release
  configuration stays unchanged.

## Scope

Own the [phone recovery flow](../../missions/lor-7oif/decisions.md#preserve-the-submission-and-the-editor).
Preserve today's capture entry points. Do not touch the sensor queue,
credential setup or real devices. Keep fictional test settings out of
production builds.
