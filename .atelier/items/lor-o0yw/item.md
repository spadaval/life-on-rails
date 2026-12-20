---
schema: atelier.item
schema_version: 3
id: lor-o0yw
title: Recover the same submitted Note when Quick Capture reopens and keep newer typing
status: open
mission: lor-7oif
labels: []
priority: medium
blocked_by:
- lor-i1a0
implementers: []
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

- [ ] Drive the published protocol with the existing server settings and
  auth. Check the same wire examples as the server. Old servers, redirects,
  changed destination, wrong generation or missing receipt preserve the
  attempt. No legacy fallback.
- [ ] Test interruptions around every storage and send boundary, stale
  completions, a fold or recreation, a new sheet, a changed and undone
  draft, and an explicit later Note. Reopening alone cannot contact the
  Note endpoint.
- [ ] Use the existing sheet, with an accessible action for each recovery
  state. Exercise slow, ambiguous and accepted replies while typing. Check
  Task and Ask still work. Verify private storage and sanitized errors. Run
  Android and shared UI tests on the designated build host.

## Scope

Own the [phone recovery flow](../../missions/lor-7oif/decisions.md#preserve-the-submission-and-the-editor).
Preserve today's capture entry points. Do not touch the sensor queue,
credential setup or real devices. Keep fictional test settings out of
production builds.
