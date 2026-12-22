---
schema: atelier.item
schema_version: 3
id: lor-zhbr
title: Show only verified note text on task, project, people and Notes screens
status: in_review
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

- [x] Inventory the SQL readers, direct joins, public and cached entry
  points. Cover task context, intent detail, project cards, People,
  entity lookup, Notes, graph, search, changes, API, CLI and the file
  helper. Show the reviewed path and current binding. A name change
  alone never changes page selection or ownership.
- [x] Remove the previous bound-row exception wherever format 4 is
  possible. Cold and warm tests must lose one setting, marker, path,
  membership row or identity witness at a time. Withhold possible
  members on damage and prove unrelated rows using independent evidence.
  Keep reserved and digest behavior, journal and ordinary siblings
  available when safe. Verify automatic retries cannot create a member.
- [x] Exercise a transfer and detachment using the shared contract.
  Check selection by the task, direct parents of any type and waiting
  entity, including ambiguous names and non-direct ancestors. If any
  required page is unavailable, give an actionable refusal before
  returning context. Preserve operational facts and unaffected tasks.
  Call the exact CLI request named by the worker and verify it returns
  no partial or stale Markdown on failure. Leave the worker prompt alone.
- [x] Exercise the editor and helper across a stale base, a newer live
  draft, a changed subject and an unavailable file. Verify exact saves,
  omitted links, paths and excerpts, editor survival and recovery in a
  browser. Retain existing SQL and publisher receipt behavior. Keep the
  phone receipt transaction on one connection.
- [x] Check subject-targeted creates even at excluded roots. Exercise
  both subject columns and concurrent attempts. Withhold the message
  and `detail.existing` slug on unavailable duplicates through API and
  CLI. Keep earlier-format bound behavior only with positive evidence.
- [x] Verify the operational write replies and compare all People,
  device, task and card callers named in the decisions. Keep the person
  hub in one verified transaction. Hold a concurrent transfer between
  queries and check page-only importance after redaction. Replace
  reader refusals without re-entering locks from write transactions.

## Scope

Use the verified reader under the same lock as selection. Cover
prior installations, mixed and double outages. Never change who a
worker is, what operational fields it may read, or its role prompt.
Leave product admission disabled.

## Report

A contact merge now changes which note appears with the person and
their waiting tasks. Deleting a project leaves its note editable by
slug and out of task context. Renaming either subject keeps the same
page. The [reader inventory](../../../docs/subject-notes.md#what-remains-available-when-a-note-is-offline)
lists the screens and commands checked.

The [worker's CLI request](../../../tests/installed-page-serving/subjects.test.ts)
returned the standing role, task note, direct parent notes and waiting
person's page. It returned no Markdown and an operator diagnostic when
the role or a required note was unavailable. The task and directory
still exposed their operational fields. The person test held a real
transfer between queries. People retained the contact's importance
while omitting its unavailable page.

A cold or warmed coordinator can use either publisher's local checkout
to identify a stale SQL copy, even if the other control is older or
missing. Only a verified installation can serve it. The same checks
kept a conflicting base, duplicate creation and old registrations from
returning hidden text or a link. An independent database with the same
slug remained usable. Phone capture kept its one connection through a
publisher outage.

Six [browser trials](../../../docs/topic-admission-serving.md#reproduce-the-checks)
ran against the development server with fictional records. The editor
retained the draft through a refusal. Each successful recovery had one
receipt and one version. Each competing edit case preserved both
changes with two receipts and two versions. In the two linked runs with
screen captures, People, Goals, the graph, a journal day and an ordinary
note opened before the outage, during it and after recovery. The wall
reader rendered the first sentence of a fictional brief on a four-gray
frame. The phone and wall checks used their readers without devices.

Recovery took time. In the six development trials the first POST
returned in 139 to 178 ms. The next took 7.1 to 11.8 seconds. One
additional ordinary-note trace on the parent took 8.7 seconds and
one on this branch took 9.5 seconds. Both spent over two seconds
between `before-ref` and the SQL commit. Check compiled save times
separately before attributing the delay to any one step.

TypeScript passed. Tests ran serially within each isolated cluster of
PostgreSQL 18. The archive suite ran immediately after each of the two
suites that exercise publisher and backup recovery.

| Checks | Passed |
| --- | ---: |
| Pure | 482 |
| Ordinary database operations | 329 |
| Installed serving, including 38 linked reader cases | 132 |
| Installed topic writer | 237 |
| Original topic writer | 27 |
| Dated writer | 110 |
| Mixed publishers and mixed recovery | 37 and 1 |
| Topic memory | 21 |
| Matched backup | 87 |
| Archive | 34 twice |
| Phone capture | 47, 11, 3 and 49 |

A surviving local checkout and the local database name can block an
unsafe raw read. A jointly replaced old SQL inventory and lost Git
history cannot establish later enrollment. Restore the matched set.
Tests made no external requests or live changes. Product admission,
startup and worker dispatch on SQL 4 still await the
[integrated rehearsal](../lor-s1cj/item.md). The
[backup item](../lor-yjyb/item.md) carries recovery forward.
