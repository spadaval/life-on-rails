---
schema: atelier.item
schema_version: 3
id: lor-jryt
title: Read a topic edit and a dated save under the same transaction
status: changes_requested
mission: lor-kpru
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Aff695778-2d63-48e3-b054-b184e403f698
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T02:28:39.876Z
---

## Goal

A mixed query sees both latest Git saves on one transaction. A single
topic query can still work while a journal is disconnected, and vice versa.

## Ready for review

- [x] Add an explicit disposable coordinator for the existing topic and
  dated publishers. Verify the same database and server, repository and
  guard identities, disjoint membership and the pool binding. Reject
  unrelated databases, duplicate publishers, overlapping membership,
  unmarked repositories and missing or altered guards before a mixed read.
- [x] Reuse reconciliation under both transaction locks in a stable order.
  Run the mixed callback on that transaction, with neither group's write
  override. After a failure, readers get no partial result. Prove that a
  concurrent save cannot pass mid-read and that locks release on error.
- [x] Route reads and mutations for each group through one registration.
  Keep single-group operations isolated. Route a first day or week create
  to the dated writer. New topics stay on SQL. Refuse a stale writer.
- [x] Exercise two pending publications, each alone and both together,
  an interruption between repairs, recovery by a new process, a repeated
  request after a lost reply and a mismatch in either chain. Verify the
  latest projection, file, receipts, exact history and count of updates.
- [x] Implement the selection contract in decisions.md. Test exact slug
  forwarding, mixed prefix listings, the duplicate-topic create refusal
  and new-topic SQL path. Take both locks before touching either table.
  Verify all topic triggers and clear each write permission immediately.
  Fail the second repair and verify with independent SQL that neither
  projection advanced before a fallback or another read.
- [x] Keep the dated, topic, archive and serving tests green. Document
  lifecycle, caller responsibilities, lock order and limits.

## Scope

Shared publisher, memory registration, new trial entry point and focused
tests. Use local socket databases with explicit test names, real
disposable repositories and synthetic records. Keep the single-writer
contracts and production boot intact. Never relax the topic safeguards.
Coordinate fixture and documentation paths with lor-6a6z.

## Report

Mixed reads now repair both Git projections and run their callback on the
consuming pool's transaction. Both advisory locks precede all page reads;
each repair clears its write permission. A second repair failure exposes no
partial SQL projection. Single-group reads and saves remain independent.

The disposable `installMixedPageTrial` factory verifies the database/server,
repositories, markers, guards, disjoint membership and pool registration.
Trusted slug selection preserves ordinary new topics and delegates first
date creates. Topic guards now verify all four triggers and their function.
Ordinary boot and standalone writer signatures remain unchanged.

After review, mixed reads check both sets of guards before the first
membership query. A removed schema now returns a storage refusal on
installation, list and Notes reads. Exact journal reads still work. Closing
the trial also invalidates held write handles. A callback's own SQL error
still reaches its caller unchanged.

Serial runs passed 27 mixed tests, 27 topic and client tests, 103 dated
and serving tests, 34 archive tests, 21 memory tests and 439 pure tests.
Type checking, diff whitespace and Atelier validation passed. Tests cover exact retained history, receipts,
physical update counts, callback failure, competing saves, both publication
orders, process death between repairs, fresh-process recovery and topic-only
reversal with a saved dated draft. The vault suite needed its separate
backup URL configured before its successful run. Existing client suites
used loopback HTTP for CLI tests; no external endpoint was contacted.

The integration hooks and fictional fixtures were sent to the lead.
`docs/mixed-page-writer.md` documents lifecycle and scoped-read filtering.
The following item owns Notes/UI fallback and full client recovery; scoped
callbacks must exclude every unselected group's derived data. No live
configuration, normal workspace data, build, push, merge or lor-6a6z file
was changed. Independent review remains the lead's next step.

### Responses

- 1-pztp.1: fixed in f6992148e62d28be55827691d98e0dfca67177be
