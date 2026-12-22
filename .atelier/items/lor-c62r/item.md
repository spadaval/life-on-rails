---
schema: atelier.item
schema_version: 3
id: lor-c62r
title: Keep a phone reply attached to its submission while the result is uncertain
status: in_review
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

- [x] Follow [the composer and confirmation rules](../../missions/lor-6dc7/decisions.md#decisions).
  A delayed response cannot clear later typing or a new reply target.
  Prove one handoff after losing a response and two under intentional
  repetition. No automatic submission on reopen.
- [x] Check the shared payload and reply contract with the server vectors,
  the app transport and the in-process controller. Exercise failure,
  incompatible servers, ambiguous check results, and independent read
  and work actions. Run affected Android and shared UI tests. Supply
  a testable build and the steps to exercise it with fictional inputs.
- [x] Distinguish a typed preflight refusal from a collision or
  ambiguous error. Warn before starting over, keeping the draft.
  Require a separate Send after that choice.
- [x] Check an unchanged reply after its own acceptance pushes the
  quoted message out of the latest 50. Preserve the original ID and
  quote on Check without enabling a fresh send to a missing target.

## Scope

Use [lor-3k3v](../lor-3k3v/item.md). Keep the existing Android composer
lifetime. No on-disk queue, extra permissions, work answer changes,
Quick Capture or web changes.

## Report

An unchanged reply now has a Check action after a lost response. It keeps its
ID, words, original server and quote for the process lifetime, including
after the quoted message leaves the latest 50. A check cannot send. Editing
a pending draft or starting over warns about duplication. An old response
cannot confirm a replacement, even when the text matches again.

[Reproduction steps](../../../docs/assistant-submissions.md#focused-checks-and-disposable-trial)
cover the control and wire cases. The new assertions failed before the
fixes for contradictory or repeated fields, a missing-quote refusal on
an unquoted send, and edits during a pending send. Controller tests also
cover retargeting, changing the device URL, independent work and read
actions, and a fresh send with an unavailable quote.

After round one, both start-over choices use the wrapping layout and a
bad address gets the same setup guidance at the first tap as on the wire.
The earlier web change at `0ecc3449` corrected the protocol overview on
main. The emulator showed both choices, with no clipping at its normal
size. Enlarged fonts were not tested.

At `cbb05c80`, TypeScript checking and 85 tests in the shared contract and
Assistant suites passed. The build host ran `:app:assembleDebug`,
`:app:assembleNoteRehearsal`, `:app:testDebugUnitTest`,
`:app:testReleaseUnitTest`, `:homecore:allTests` and
`:app:processReleaseMainManifest`. The reports showed 210 debug, 210 release,
362 Android host and 360 Wasm Node tests passed. Gradle skipped the Wasm
browser task. The rehearsal variant alone used a disposable inbox activity
and package. The production app and shared source files matched Git.
The manifest check found one activity, Internet only, no services or
launcher role. The release manifest kept its normal entries.

The API 35 emulator ran the compiled inbox against an isolated server
built from `fac251f2`, a disposable PostgreSQL database with 22 migrations
and a fictional recording command. The receiver recorded one call for a
quoted reply when the server stopped after commit and the phone lost the
response. Refresh, Queue, Inbox and Check preserved the quote and confirmed
that one delivery. A separate Send of the same words made two calls and two
observations in total.

An interrupted observation left the third attempt uncertain. Check and
Start over made no additional call. A fourth deliberate Send brought the
totals to four calls, three observations and four attempt records. Editing
away and back to the same words while that response was withheld kept both
the draft and the warning after the acceptance arrived. Against the earlier
server at `b6d759c6`, both actions returned HTTP 400 and the receiver
count stayed zero. The rehearsal package and temporary port mapping were
removed.

The [integration item](../lor-08go/item.md) owns the repeatable cross-client
fixture and the backup comparison. This check used the real composer,
controller and transport. It did not install a launcher or contact a live
assistant.
