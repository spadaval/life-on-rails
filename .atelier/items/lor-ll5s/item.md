---
schema: atelier.item
schema_version: 3
id: lor-ll5s
title: Give all assistant launches the same opt-in workspace and rehearse recovery offline
status: in_review
mission: lor-9z1n
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A20d389d9-ff16-4ee1-aa25-4ff3ece072ed
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T17:30:19.152Z
---

## Goal

Make one opt-in launch directory apply to every assistant job. Keep replies
on the configured inbox thread and make each new launch select its role
without relying on ambient instructions in the destination.

## Ready for review

- [x] Drive the four scripts and server launcher with a default, a directory with spaces set only in the env file, process precedence and restoration (absent and empty). Follow the path rules in decisions.md. Check child environments for unrelated credentials. Validate the server path on launch without breaking startup.
- [x] Check an invalid destination before reserving work or the no-mail exit. No worker starts on empty or refused reservation. Separately test a failed versioned begin in the database. A worker prompt starts with that claim and stops on refusal.
- [x] Verify an explicit agent-page prompt on every new launch, including the server helper. The launchers write no role files and work in a destination without any.
- [x] Run real t3Handoff against a recording LOR_T3_BIN with a busy inbox across switch, restart and rollback. Keep a single send per app reply on LOR_CHANNEL_THREAD and create no thread for it. In the same rehearsal start a job in the configured directory.
- [x] With outbound delivery disabled, present a recorded external message ID, completed work ticket and acknowledged mail batch again after restart. Count handoffs and acknowledgements. Distinguish fresh app sends and ambiguous crash windows from durable receipts.
- [x] Update .env.example, the product spec and operating guidance with the timer and server reload boundaries, destination instructions, readers, writers, drain, verification and rollback. Report focused runner, channel and test database checks and the typecheck.

## Scope

Runner scripts and their configuration, the server's existing launcher,
tests and documentation. Keep normal inbox replies, the default workspace,
timer models and mail batch filtering compatible. No deployment, service
reload, real delivery or database migration.

## Report

All new assistant jobs now use one opt-in `LOR_ASSISTANT_DIR`, while inbox
replies keep the existing `LOR_CHANNEL_THREAD`. `runner/launch.mjs` supplies
the shared directory resolver, explicit role prompt and restricted child
environment to brief, nightly, queued work, headless mail and the server's
launch helper. No role files are written in the destination.

The resolver reads the env file as data, with process precedence and empty
restoration, permits spaces, resolves directory symlinks and refuses
relative, expanded-looking, missing, non-directory or inaccessible choices.
Explicit missing/unreadable configuration is an error. Mail checks before
reading the queue/no-mail exit; work checks before reserving. Empty and
refused reservations launch nothing. Worker prompts begin with the exact
versioned claim and stop on refusal. Server validation occurs on launch,
so a bad directory does not prevent startup or inbox handoff. The server
also rejects malformed T3 start responses through its promise, rather than
throwing from an asynchronous callback.

Validation used only temporary homes, fictional inputs, recording command
substitutes and the item's isolated `radio_test` PostgreSQL cluster.
`LOR_ENV_FILE=/dev/null` and `LOR_NO_JOBS=1` were set; database checks set
`DATABASE_URL` and `LOR_TEST_DATABASE_URL` to the supplied temporary socket.
No live settings, queues, services, providers or outbound delivery were used.

- `pnpm test tests/runner.test.ts tests/channel --maxWorkers=1`: 35 tests.
  The real scripts cover default, file-only paths with spaces, process
  precedence, explicit env files, absent/empty restoration, symlinks,
  invalid choices, unrelated child credentials, the pinned Astra model
  and unchanged mail batch/final-answer filtering. Server tests cover
  launch-only validation, busy handoff and malformed responses.
- Focused database checks: 27 existing channel/work/mail tests plus 3
  workspace rehearsal tests. The final rehearsal file passed after adding
  the full server launch selection matrix. A fresh process per request
  exercises actual `t3Handoff` and records seven sends to the busy configured
  thread: five fresh app sends, one dashboard request and one external ID.
  The switch starts exactly one worker and one mail run in the configured
  directory. Restarts and both forms of restoration reserve no completed
  work, start no extra mail run, and remove zero additional IDs when the
  acknowledged batch is presented again. Worker finish is recorded once.
  A stale begin fails before binding; a second worker cannot bind after
  the accepted claim.
- `pnpm typecheck`, shell syntax checks, `git diff --check` and
  `atelier check` pass. No build or migration change was needed.

The crash rehearsal separately exits after recorded T3 acceptance and
before LoR's observation. Restart produces a second handoff for that ID,
with one durable observation; another replay produces none. This confirms
the existing lor-wny6 acceptance gap, not exactly-once effects. App/dashboard
sends have no retry ID and are never replayed during restoration. Mail
that acted before acknowledgement remains lor-doyc. Neither gap is hidden
by changing the directory.

`.env.example`, the product spec and `docs/assistant-workspace.md` describe
timer reads, the server restart boundary, standing page and output readers
and writers, drain, verification, rollback and those receipt limits. The
old default and live instruction source remain available. This branch is
submitted for independent review; there was no deployment, service reload,
live switch or merge.
