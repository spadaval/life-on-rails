---
schema: atelier.item
schema_version: 3
id: lor-zhbr
title: Show only verified note text on task, project, people and Notes screens
status: building
mission: lor-lg93
labels: []
priority: medium
blocked_by:
- lor-6t5f
- lor-w0fa
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T12:30:45.903Z
---

## Goal

When subject text is unavailable, workers must not be handed an old
SQL body and a project card must not leak it. Implement
[the reader policy](../../missions/lor-lg93/decisions.md#select-readers-from-verified-membership).

## Ready for review

- [ ] Inventory the SQL readers, direct joins, public and cached entry
  points. Cover task context, intent detail, project cards, People,
  entity lookup, Notes, graph, search, changes, API, CLI and the file
  helper. Show the reviewed path and current binding. A name change
  alone never changes page selection or ownership.
- [ ] Remove the previous bound-row exception wherever format 4 is
  possible. Cold and warm tests must lose one setting, marker, path,
  membership row or identity witness at a time. Withhold possible
  members on damage and prove unrelated rows using independent evidence.
  Keep reserved and digest behavior, journal and ordinary siblings
  available when safe. Verify automatic retries cannot create a member.
- [ ] Exercise a transfer and detachment using the shared contract.
  Check selection by the task, direct parents of any type and waiting
  entity, including ambiguous names and non-direct ancestors. If any
  required page is unavailable, give an actionable refusal before
  returning context. Preserve operational facts and unaffected tasks.
  Call the exact CLI request named by the worker and verify it returns
  no partial or stale Markdown on failure. Leave the worker prompt alone.
- [ ] Exercise the editor and helper across a stale base, a newer live
  draft, a changed subject and an unavailable file. Verify exact saves,
  omitted links, paths and excerpts, editor survival and recovery in a
  browser. Retain existing SQL and publisher receipt behavior. Keep the
  phone receipt transaction on one connection.
- [ ] Check subject-targeted creates even at excluded roots. Exercise
  both subject columns and concurrent attempts. Withhold the message
  and `detail.existing` slug on unavailable duplicates through API and
  CLI. Keep earlier-format bound behavior only with positive evidence.
- [ ] Verify the operational write replies and compare all People,
  device, task and card callers named in the decisions. Keep the person
  hub in one verified transaction. Hold a concurrent transfer between
  queries and check page-only importance after redaction. Replace
  reader refusals without re-entering locks from write transactions.

## Scope

Use the verified reader under the same lock as selection. Cover
prior installations, mixed and double outages. Never change who a
worker is, what operational fields it may read, or its role prompt.
Leave product admission disabled.
