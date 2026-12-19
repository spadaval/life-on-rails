---
schema: atelier.item
schema_version: 3
id: lor-doyc
title: Mail retries do not repeat what an earlier attempt already did
status: changes_requested
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A85b56b6e-5e7c-422b-9853-e565eebfb657
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-11-10T05:21:29.544756981Z
---

## Goal

A mail run that fails part-way is retried in a fresh session two minutes later, and can repeat what it already did: a second WhatsApp message, a second flagged task (review finding lor-5fz3). Since the runner now clears only the messages a run names as handled, the gap is a run that acted on a message and then died before replying.

## Done when

- [x] A retried mail run does not repeat a message or flag an earlier attempt already sent for the same Gmail id.


## Report

A fresh mail attempt cannot repeat a LoR message, task creation or flag
recorded for the same Gmail ID. Such arrivals stay queued for inspection;
untouched IDs in the same batch remain retryable. The runner registers its
actual thread and batch before launching Codex, and the API requires valid
per-message provenance instead of relying on the prompt.

The existing observation store holds run provenance and effect receipts.
Local writes and their receipts commit together. A WhatsApp receipt is
reserved immediately before sending, after local preflight; a lost reply,
partial delivery or server crash leaves an uncertain hold. Recovery appears
once in the app inbox, in `lor mail pending.recovery` and in the timer
journal. Operators can acknowledge completed work or release a hold with
an audited reason. Multiple effects in the original run remain possible;
an uncertain send stops even that run. Existing final-reply and batch-ID
acknowledgement rules, in-app delivery and quiet flags are preserved.

The tests now cover two additional failure modes found in review. A
successful model turn named a delivery after the transport lost its
reply. The timer kept it queued while removing a different completed
arrival. Polling during a healthy run produced no inbox notice. Only the
next serialized timer checks for remaining holds before starting a model.
Registered runs cannot release or acknowledge arrivals. Operator recovery
continues to record the reason for a retry. Internal receipts no longer
displace log entries in the timeline or changes feed.

At baseline, a fresh process saw both arrivals even after writing one
message. With these changes, the same run holds the affected ID and the
unaffected one stays runnable. Tests use the actual CLI, API, runner
scripts and a fictional transport. A lost reply, a partial multipart
delivery and termination after acceptance all preserved the hold.

All 277 database tests passed against an isolated local socket cluster,
including the demo cases with their existing database guard. All 388 unit
tests passed. Typecheck, shell syntax, diff and record checks passed.
No real mailbox or service was used. See [mail recovery](../../../docs/mail-recovery.md).

Caller-supplied thread IDs distinguish workflows. They do not authenticate
a second principal. External delivery can still need inspection. The
original run can intentionally take multiple actions. Historical effects
and writes outside these LoR commands have no new receipts.

### Responses

- 1-qo13.1: fixed in b52247d4c6bf49c11a749ac4cae6f2e8231a7280
- 1-qo13.2: fixed in b52247d4c6bf49c11a749ac4cae6f2e8231a7280
