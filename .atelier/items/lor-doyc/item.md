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

Evidence:

- Before implementation, the new real-CLI/API/DB regression failed: after
  posting the message for `abc` without acknowledgement, pending mail still
  returned both `abc` and `def`, rather than leaving only `def` runnable.
- `pnpm test --maxWorkers=2`: 388 tests passed in 42 files.
- Latest affected DB run (mail replay, mail, channel, assistant workspace,
  world, work and device): 84 tests passed in seven files. The replay suite
  includes actual mail scripts and CLI, receipt-write rollback, concurrent
  writes, reflags, distinct Gmail IDs, multiple effects, a missing
  provenance refusal, no-effect retry and failed acknowledgement.
- External-send fixtures exercise the actual WhatsApp transport code.
  Every request is accepted afresh, without a retry key or delivery lookup.
  Tests lose a reply, lose a later part's reply, and exit a server process
  with code 42 immediately after acceptance. Fresh processes still find
  the durable hold, even without an outbound channel observation.
- Full DB run: 269 passed; three demo cases refused the required
  `mail_replay_test` database because their existing guard accepts only
  `life_on_rails_test`. That safety guard was left intact. These are
  environment refusals, not a changed mail expectation.
- `pnpm typecheck` and `git diff --check` passed.

All app and DB test commands used the prepared disposable database at
`postgres:///mail_replay_test?host=/tmp/os-routing.6wpTxXxx/pg-socket`, with
both URLs set, that `PGHOST`, `LOR_ENV_FILE=/dev/null` and `LOR_NO_JOBS=1`.
Only fictional data and offline transports were used. No migration, heavy
build, live role edit, real mail/message or service change was needed.
The spec and `docs/mail-recovery.md` document the behavior and recovery.

Remaining limits: this is a durable replay hold, not exactly-once external
delivery. Recovery can require inspecting the earlier session and actual
recipient conversation. Arbitrary tools outside the protected LoR paths,
and historical effects without mail provenance, have no receipt. The same
original run may intentionally make several local effects for one Gmail
ID; fresh attempts are blocked. Independent review is pending with the
parent thread. Nothing was pushed or merged.
