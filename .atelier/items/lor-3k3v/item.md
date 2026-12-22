---
schema: atelier.item
schema_version: 3
id: lor-3k3v
title: Make two submissions of one question reach the assistant only once
status: in_review
mission: lor-6dc7
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Ad0e25243-590f-4c13-b6a7-5e77e52e6125%3Adelegate-task%3Acf098ca2-b3b0-4681-bb06-107671870ccb
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-22T14:06:36.605Z
---

## Goal

Make an unchanged question safe to check after a lost response. Give
Today and the app a shared operation with the [same rules](../../missions/lor-6dc7/decisions.md#decisions)
and prove it with a real database and a counting handoff.

## Ready for review

- [x] Implement distinct submit and check requests for dashboard
  questions and app messages, including quoted replies. Older
  parsers must refuse the new shape. Preserve legacy callers, dates,
  sender, wrapping, reply references and unrelated device actions.
- [x] Commit a hold before the handoff. Race identical first requests
  on separate clients and processes and a check against a blocked
  handoff. After acceptance, commit exactly one observation and a
  matching receipt together. A recheck works after configuration or
  quote visibility changes and never launches a command.
- [x] Cover changed payloads, origin, date context, quote, malformed
  IDs and evidence, missing quotes on initial sends, unrelated IDs,
  and identical text under a fresh ID. A refusal before reservation
  creates no attempt. An unclear result, interrupted process or
  failed observation never permits another dispatch under that hold.
- [x] Separate client identity from the recorded destination. Bound
  inputs and keep dashboard context off the app endpoint. Test
  operation-bound preflight refusals separately from uncertainty
  and conflict, including identical HTTP statuses. Return no raw
  message, CLI error or destination in reply metadata.
- [x] Exercise the HTTP boundary, actual SQL and independent receiver
  counts, including a real restart. Prove missing evidence on a
  check has no write side effect. Add reusable fixtures and document
  versioned inputs, results and recovery limits for both clients.
  Run typecheck, pure and affected database tests.

## Scope

Keep the ordinary command and conversation. Add no schema, grants or
services. No app UI, message content in the receipt, history matching
by prose or automatic retry. Leave the old paths available.

## Report

An unchanged version 1 submission can now be checked without another handoff.
The winning first request commits a hold before the ordinary CLI command.
Acceptance commits one channel observation and its matching receipt together.
Legacy callers keep their existing send semantics.

- `src/shared/assistantSubmission.ts` exports `submissionRequestSchema`,
  `dashboardSubmissionRequestSchema`, `appSubmissionRequestSchema`,
  `submissionResultSchema`, `parseSubmissionResult`, `SubmissionRequest` and
  `SubmissionResult`. Requests use `version:1`, a distinct `submission-submit`
  or `submission-check` action, and a nested submission. Old Today and device
  parsers refuse this shape before dispatch. Both origins reject extra fields
  and enforce 16,000 UTF-16 units after trimming. The installed Zod version
  counts code points for `.max`, so the new contract checks `length` explicitly.
- Today exports `submitAskAgentFn` on its own server-function boundary. The
  app uses the existing assistant HTTP endpoint through `handleAssistantRequest`.
  Dashboard context cannot enter through the app endpoint. Existing send,
  read and work actions pass their compatibility tests. The shared quote,
  timestamp, sender and wrapping helpers preserve the ordinary conversation.
- `submitAssistant` stores content-free versioned evidence in `sync_cursor`
  under `assistant_submission:v1:<id>`. Its request fingerprint excludes the
  original private destination. The destination is structurally validated and
  captured before commit. SQL races on independent pools and HTTP processes
  dispatch once. Check reads a repeatable-read, read-only snapshot and verifies
  the receipt against its observation, even after settings or quote visibility
  change. Malformed evidence, payload conflicts and held attempts cannot send.
- Independent recording-executable counts show one call and one observation
  for concurrent identical sends. Killing a server after its hold but before
  launch leaves zero calls and zero observations; killing after receiver
  acceptance leaves one call and zero observations. Restart, check and repeated
  submit add no calls in either case. A completed receipt survives a real server
  restart. A nonzero CLI result after recorded acceptance remains held. SQL
  observation and receipt failures roll back both acceptance writes. Synthetic
  loss of a real commit's acknowledgment prevents dispatch after hold commit,
  or permits read-only confirmation after receipt commit. Fresh IDs remain
  independent, including deliberate identical text.
- `android/fixtures/assistant-submission-v1.json` supplies fictional request,
  result and UTF-16 boundary vectors for web and Kotlin. The fixture is under
  Android so its build-host sync includes it. `docs/assistant-submissions.md`
  documents the wire contract, fixture expansion, outcomes and recovery limits;
  the product spec links it. Missing-evidence checks leave SQL evidence unchanged.

Validation: verified the supplied isolated runner's SHA-256, then ran its
`complete` mode against the staged index using installed dependencies.
Typecheck passed; all 122 affected database tests and all 525 pure tests passed.
All three isolated PostgreSQL 18 databases retained exactly 22 migrations.
`git diff --cached --check` passed. No schema or grants were added.

The guarantee requires the retained original SQL evidence. A stranded hold is
uncertain, never taken over by age. Acceptance does not prove assistant work
completed. Legacy sends have no retry protection; losing client state or
restoring over evidence requires manual reconciliation.

### Further verification

A compiled trial exposed three gaps after the first review. PostgreSQL
can skip a write without an error. An inbox row can survive without
its receipt. JSON text containing NUL or a lone surrogate cannot be
recorded in a PostgreSQL JSON column. Five database tests reproduced
the problems on the original code.

Commit `dfe23c37b9ff` checks the saved hold before dispatch,
verifies the receipt and observation in their transaction, blocks a
repeat on a surviving observation and rejects the unsupported text
before dispatch. It also covers the canonical UUID cases from
`1-iklq.1` in the shared vectors and includes the actual UUIDv8 format
generated for an acceptance. Typecheck, all 125 affected database
tests and all 531 pure tests passed on that tree. The three isolated
databases each kept 22 migrations.

On the compiled server, submit, check and repeated submit produced
one receiver call and one observation. Suppressing the hold yielded
zero calls. Suppressing the receipt yielded one call, an uncertain
result and zero observations. Removing only the completed receipt
yielded no further call. Both invalid messages returned HTTP 400
before creating a hold. A missing quote returned a preflight refusal.
A changed draft returned a conflict. The earlier server rejected all
six new requests before calling the receiver. The verify skill's root
and Today screens passed without browser or asset errors.

Two disposable format 3 backups also restored with their source
unavailable. The older copy returned two uncertain checks. The later
one returned one acceptance and one uncertainty. Both checks left all
38 tables and both publication heads unchanged and made no receiver
call. A repeated phone Note matched its receipt and a stale work
decision was refused. The reproducible client and restore trial still
belongs to `lor-08go`.

The clients still use their legacy send paths until the following items.
This check used a fictional receiver. No live inbox was involved.
