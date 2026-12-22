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
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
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

## Report

The Android inbox now checks an uncertain submission instead of sending its
words twice. `AssistantWrites` freezes the versioned app payload and original
device endpoint URL in process memory. It keeps no credentials or draft files.
Only a matching accepted receipt clears the current draft; only a matching
original-submit preflight refusal permits another first attempt. Check refusals,
conflicts, generic HTTP errors, incompatible replies and malformed receipts
keep the draft uncertain. Edits and explicit quote changes invalidate the old
revision, including changing away and back to identical values.

Compose shows Check, acceptance/uncertainty notices and an explicit duplicate-risk
warning before Start over. Start over keeps words and quote and requires another
Send. Checks survive quote eviction; fresh quoted sends require a visible target.
The production panel wires the new callback. Independent work/read actions,
Quick Capture, manifests, permissions, build files and existing Note files are
unchanged.

Added shared UUID/text/malformed-result vectors, app transport/controller tests,
and common UI/contract tests. Numeric UTF-16 vectors cover unpaired surrogates
without breaking the JSON importer. The focused shared suite passes 70 tests;
`pnpm typecheck`, `git diff --check` and `atelier check` pass. Android/Gradle tests,
builds and device control were explicitly reserved for the lead and were not run.
No independent review, Atelier submission, merge, push or PR was performed.
Ready-for-review boxes remain unticked until that evidence is supplied.

The lead's synthetic rehearsal activity needs one callback alongside its existing
Send wiring: `startOver = { writes.startOver() }`. The existing callback arguments
remain source compatible, but confirming Start over would otherwise invoke the
default no-op.
No changes to the rehearsal kit, test-package build configuration or real Note
rehearsal were made. The focused Gradle tasks and fictional-input device steps
are in [the Android contract notes](../../../docs/assistant-submissions.md#android-inbox).

Assumptions and outstanding checks: endpoint equality uses the validated device
URL; current credentials may change while that URL stays the same. Client state
is intentionally lost on process death. Actual receiver counts, quote eviction,
late-reply trials, installed reopen behavior and Android compilation remain for
the lead. Controller simulations are not evidence of an installed device run.
