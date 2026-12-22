---
schema: atelier.item
schema_version: 3
id: lor-3k3v
title: Make two submissions of one question reach the assistant only once
status: building
mission: lor-6dc7
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Ad0e25243-590f-4c13-b6a7-5e77e52e6125%3Adelegate-task%3Acf098ca2-b3b0-4681-bb06-107671870ccb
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

- [ ] Implement distinct submit and check requests for dashboard
  questions and app messages, including quoted replies. Older
  parsers must refuse the new shape. Preserve legacy callers, dates,
  sender, wrapping, reply references and unrelated device actions.
- [ ] Commit a hold before the handoff. Race identical first requests
  on separate clients and processes and a check against a blocked
  handoff. After acceptance, commit exactly one observation and a
  matching receipt together. A recheck works after configuration or
  quote visibility changes and never launches a command.
- [ ] Cover changed payloads, origin, date context, quote, malformed
  IDs and evidence, missing quotes on initial sends, unrelated IDs,
  and identical text under a fresh ID. A refusal before reservation
  creates no attempt. An unclear result, interrupted process or
  failed observation never permits another dispatch under that hold.
- [ ] Separate client identity from the recorded destination. Bound
  inputs and keep dashboard context off the app endpoint. Test
  operation-bound preflight refusals separately from uncertainty
  and conflict, including identical HTTP statuses. Return no raw
  message, CLI error or destination in reply metadata.
- [ ] Exercise the HTTP boundary, actual SQL and independent receiver
  counts, including a real restart. Prove missing evidence on a
  check has no write side effect. Add reusable fixtures and document
  versioned inputs, results and recovery limits for both clients.
  Run typecheck, pure and affected database tests.

## Scope

Keep the ordinary command and conversation. Add no schema, grants or
services. No app UI, message content in the receipt, history matching
by prose or automatic retry. Leave the old paths available.
