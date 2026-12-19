---
schema: atelier.item
schema_version: 3
id: lor-rrnt
title: Keep an answered question closed when old assistant reads finish late
status: approved
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3Afaa13f9c-20d7-485e-a7a5-8af09f15830c
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T21:00:40.452Z
---

## Goal

An answer must survive an older device read arriving last. In a disposable
browser, start two focus reads of a waiting question. Hold the replies,
choose Answer & queue and wait for Ready. Deliver the old replies. The
question comes back on screen although the CLI sees one answer and Ready.
A second answer is refused by the server. The client should keep the
newer state and spare the owner a second decision.

## Ready for review

- [x] Reproduce the late successful read over a real answer, then show the
      accepted row stays ready, the other question stays open, and one POST
      gave the worker one answer. Check the assistant list and any other
      mounted consumer of the same read.
- [x] Test out-of-order success and failure. A superseded error must not
      replace a good refresh. Keep error recovery, focus, polling and
      cross-surface refresh after mutations. Include a repeatable regression
      test and the UI verification evidence.
- [x] Run unit tests, typecheck and repository checks. Keep versioned
      conflicts and the current question owner intact.

## Scope

Fix the ordering of reads from /device/assistant in the LoR web client.
Leave delivery, question identity, writes, other apps and polling cadence
alone. Use fictional data only. No release or live configuration changes.

## Report

An old Assistant read can no longer reopen an answered question. Each
`useAssistantData` instance accepts data, errors and loading completion only
from its latest started refresh. Cleanup invalidates pending reads across
effect restarts. The shared hook fixes the queue, navigation badge and
Status together without changing writes or the 60-second polling cadence.

The portable `assistant-ordering` flow in `scripts/ui-check.mjs` reproduced
the bug on Vite before the fix: two real focus GET snapshots arrived after
Answer & queue and replaced Ready. It passes after the fix, with one POST,
one answer in the worker's stored history, the other question still open,
and the navigation count intact. It also checks both success/error arrival
orders, Retry recovery, polling and Status. The six HTTP 503 console
messages in that flow are intentional fixtures. Browser logs and before/after
screenshots are supplied to the lead outside Git.

Validation passed: 425 unit tests, typecheck, all eight database work tests
(including stale versions, worker ownership and unanswered questions), the
standard Assistant desktop/phone flow, the new ordering flow, and the
verify-lor asset regression. `atelier check` and `git diff --check` passed.
All UI checks used Vite on the assigned loopback port and the supplied
disposable database. The lead owns production-build evidence; this branch
was not built for production, pushed, merged or deployed.
