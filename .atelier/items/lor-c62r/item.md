---
schema: atelier.item
schema_version: 3
id: lor-c62r
title: Keep a phone reply attached to its submission while the result is uncertain
status: building
mission: lor-6dc7
labels: []
priority: medium
blocked_by:
- lor-3k3v
implementers:
- thread:delegated-task:command%3Amcp%3Ad0e25243-590f-4c13-b6a7-5e77e52e6125%3Adelegate-task%3A5fbda03e-5b45-4f5b-8f51-0af451c2efcc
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
- [ ] Distinguish a typed preflight refusal from a collision or
  ambiguous error. Warn before starting over, keeping the draft.
  Require a separate Send after that choice.
- [ ] Check an unchanged reply after its own acceptance pushes the
  quoted message out of the latest 50. Preserve the original ID and
  quote on Check without enabling a fresh send to a missing target.

## Scope

Use [lor-3k3v](../lor-3k3v/item.md). Keep the existing Android composer
lifetime. No on-disk queue, extra permissions, work answer changes,
Quick Capture or web changes.
