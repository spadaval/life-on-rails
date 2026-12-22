---
schema: atelier.item
schema_version: 3
id: lor-c62r
title: Keep a phone reply attached to its submission while the result is uncertain
status: open
mission: lor-6dc7
labels: []
priority: medium
blocked_by:
- lor-3k3v
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-22T14:06:43.305Z
---

## Goal

Check the current phone inbox send without a second delivery.
An unanswered quoted reply stays distinguishable from the next draft,
including while the screen closes and reopens in the same process.

## Ready for review

- [ ] Follow [the composer and confirmation rules](../../missions/lor-6dc7/decisions.md#decisions).
  A delayed response cannot clear later typing or a new reply target.
  Prove one handoff after losing a response and two under intentional
  repetition. No automatic submission on reopen.
- [ ] Check the shared payload and reply contract with the server vectors,
  the app transport and the in-process controller. Exercise failure,
  incompatible servers, ambiguous check results, and independent read
  and work actions. Run affected Android and shared UI tests. Supply
  a testable build and the steps to exercise it with fictional inputs.

## Scope

Use [lor-3k3v](../lor-3k3v/item.md). Keep the existing Android composer
lifetime. No on-disk queue, extra permissions, work answer changes,
Quick Capture or web changes.
