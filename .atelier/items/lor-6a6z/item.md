---
schema: atelier.item
schema_version: 3
id: lor-6a6z
title: Prove which remaining wiki and role records can be restored without changing authority
status: changes_requested
mission: lor-kpru
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A3bc6df58-65ef-4c44-b47f-57f3b616abc9
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T02:28:45.596Z
---

## Goal

A restored wiki needs its operational links and the right assistant role.
Show which pages can round-trip as authored text and which require a
separate decision before choosing another writer.

## Ready for review

- [x] Exercise a fictional archive with ordinary notes, nested topics,
  subject pages linked to both kinds of operational record, digest and
  non-digest pages, inbox, unknown and generated slugs, days, weeks and a
  morning brief. Compare every current and historical field after restore.
  Refuse missing or wrong-table IDs, dual and duplicate bindings with no
  partial changes. Record semantic mismatch for a wrong-kind existing
  subject as a limitation. See the restoration contract in decisions.md.
- [x] Prove role selection and membership through actual digest and task
  context readers on both sides. Include competing text in an ordinary
  note. No file can replace the approved role. Trace each of the four
  launchers to its inputs and verify their contract with isolated data.
  Use no real assistant, provider calls, delivery, credentials or account.
- [x] Compare source against restored SQL. Pin the approved role bytes
  and digest membership, then demonstrate on a separate imported copy
  how an altered agent page affects both context readers. Explicitly
  refuse adoption, with every launcher stubbed. Include the server's
  channel handoff and workspace paths alongside all four runners.
- [x] Distinguish append retries and pending captures from history. Check
  the real local phone Note path and the separate operational cases with
  fake requests. Demonstrate what an uncertain reply can do. State the
  recovery requirement before any ownership change.
- [x] Record an actionable ownership matrix with links to sources,
  limitations, refusals and exact reproduction commands. Distinguish a
  page's authoring group, digest inclusion, subject binding, runner use
  and role authority. Do not silently classify an unknown slug as movable.

## Scope

Use existing archive, memory, capture and runner fixtures, new focused
tests and a separate companion document. No new activation path, change
of authority, personal examples or new behavior in production. Coordinate
dedicated socket databases and directories with the lead. Propose any
needed product fix separately.

## Report

The remaining wiki round-trips exactly, but recovery does not approve an
assistant role or establish a subject's meaning. New focused tests and
[the companion document](../../../docs/remaining-wiki-recovery.md) record
the boundary without changing production code, shared files or ownership.

- Recovered 14 fictional pages and 28 sparse retained versions. Compared
  every current/history field against original SQL and all public
  operational tables before/after. Covered ordinary and nested authored
  pages, both operational subject tables, guidance/digest membership,
  inbox, unknown/generated slugs, days, weeks and a morning brief.
- Independently pinned approved fictional `agent` bytes, including CRLF,
  and four digest members in `remaining-wiki.fixture.ts`. Actual digest
  and task contexts match on source and successful recovery SQL. Neither
  selects the competing role text in an ordinary non-digest note.
- On a separate recovered copy, a Git body edit to `agent` reaches both
  real context readers. Selecting `agent` does not authenticate its body.
  The independent role/membership pin refuses adoption; the successful
  copy remains identical. A membership-only check would miss the change.
  Removing digest membership also leaves the task reader's direct role
  lookup intact.
- Seven damaged subject variants refuse without partial page/history or
  operational writes: missing IDs in either table, wrong-table IDs in
  either direction, dual binding and duplicate subjects in either table.
  A correct UUID with the wrong entity/intent kind is accepted, demonstrating
  the documented semantic adoption block.
- Traced all four runner sources, their common role/model/workspace and
  mail/work inputs. Checked the actual server new-thread and existing
  channel-handoff functions through recording-only process stubs. Verified
  physical workspace selection, restoration and credential stripping.
  No shell launcher, real assistant, delivery or provider executed.
- Traced the current phone Note request and exercised the real handler
  with fake request JSON. A committed append with a lost response followed
  by retry produces duplicate text and versions 8 and 9. Repeated task
  requests create distinct operational IDs; legacy ask queues an agent
  task, while the current phone Ask Agent uses T3 directly. A page-only
  recovery omits those operational captures. An actual browser draft
  checkpoint preserves separate pending-attempt and newer unsent bytes
  without creating page history or resubmitting.

Review exposed an early configuration read through three imports, including
the clock. All three now load after fixture validation. With a sentinel env
file in place of /dev/null, both database suites refused before loading it.
The three-database trial has a separate Vitest configuration and file pattern.
The original archive command passed all 34 checks with no backup or application
URL set. Both server launch checks received fictional database and token values
to strip from the child environment.

In total 90 distinct serial tests passed, including 17 new focused checks, 28
existing archive checks, 6 socket checks and 39 existing draft/file/Git
checks. `pnpm typecheck` and `git diff --check` pass. Reproduction commands
and the ownership matrix are in the companion document. Used only the
three explicitly assigned disposable, pre-migrated databases, matching
socket settings, jobs disabled and `/dev/null` configuration. No builds,
services, cluster/permission changes, pushes, merges or extra agents.

Limits and follow-up: runner shell contracts and Android source paths are
checked statically; the server handlers/readers run, but HTTP authentication,
Android UI, real runners, model compliance and delivery do not. Page history
does not cover operational captures, browser drafts or a full installation
backup. Before any ownership expansion, independently reconcile approved
guidance bytes/membership and operational subject meaning. Drain capture
writers and reconcile uncertain appends; durable request identities and
receipts require separate product work, not a retry in this exercise.

### Responses

- 1-wmrj.1: fixed in cf0cae15ae7d21f4d2fd1fbb81e37b2f0bdc0875
- 1-wmrj.2: fixed in cf0cae15ae7d21f4d2fd1fbb81e37b2f0bdc0875
