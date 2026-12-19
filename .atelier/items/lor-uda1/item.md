---
schema: atelier.item
schema_version: 3
id: lor-uda1
title: Extend the proven page writer to reversible daily and weekly enrollment
status: changes_requested
mission: lor-wogz
labels: []
priority: medium
blocked_by:
- lor-a27b
implementers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A56a5fcfe-8d9f-4538-a042-87cd4e3eba7e
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T20:06:04.908Z
---

## Goal

An operator can enroll existing and future daily and weekly notes in
the same recoverable Git writer, leaving the brief and other pages alone.

## Ready for review

- [x] Reuse the lor-a27b writer. Add an explicit dated mode, verified
      database, vault and prefix, separate ref, exact inventory and
      read-only preflight. No activation or fallback from app defaults.
      Require a clean target and pinned baseline. Preserve the topic
      rehearsal and the disabled path.
- [x] Verify valid dates and ISO weeks including year boundaries, both
      first creates and updates. Cover conflicting slugs, bad dates,
      entity, intent and digest refusal. Protect ownership in PostgreSQL
      against older clients and direct competing creates and updates.
- [x] Exercise sparse history, attribution, CRLF, a missing final newline,
      restart, post-publication failure, no-op and an intervening edit
      before retry. Cover loss of configuration and unexpected ref heads.
      Never acknowledge a partial projection as complete.
- [x] Rebuild only the enrolled group, compare exact rows, preserve all
      controls including morning briefs, reverse after a later write and
      prove the previous writer alone can edit. Run isolated writer and
      page checks, typecheck and repository checks.
- [x] Specify the required Git, file and SQL steps from decisions.md.
      Exercise Git session persistence, receipts for identified creates,
      legacy duplicate slugs and a failed file step. Prove guard install,
      restore, inactive marker and refusal by a stale process after reverse.

## Scope

Core ownership and operator controls, with no serving activation.
Document interfaces for lor-dwp5 and lor-sknk. Keep user settings and
ordinary routes unchanged until integration.

## Report

Daily and weekly pages now use the proven Git-first publisher through an
explicit operator API and CLI. Normal installs and routes are unchanged.
`TopicWriter` keeps its original public class and method signatures over
`scripts/page-writer-core.ts`; both modes use the real page transactions.

- `scripts/dated-writer.ts` exposes inspect, activate, open, rebuild,
  guard removal and guard restore. Enrollment requires a canonical existing
  ordinary vault, explicit prefix/database, marker, exact inventory,
  unchanged preflight pin and confirmation. Other refs, including capture,
  HEAD, index and unrelated drafts are preserved. Dangling and resolved
  symbolic private refs, foreign heads and changed markers refuse.
- The returned writer creates future valid dates, saves edits, gates reads,
  persists file sessions, imports verified drafts, reconciles and reverses.
  Receipts cover identified creates and updates across later edits/rebuild.
  Legacy duplicate creates retain the existing-page refusal. A versioned SQL
  guard protects current IDs and future dated slugs even without settings.
  Reverse returns the latest rows and keeps an inactive marker; stale writers
  refuse after restart and after trigger removal.
- Git publication requires file installation and verification before SQL
  acknowledgement. The durable journal also resumes a prepared publication.
  A failed file or SQL step leaves the operation pending; affected reads
  refuse until reconciliation. The disposable adapter tests this ordering.
  Missing blobs are batched, immutable Git objects are cached, and recovery
  projects changed pages only. Unrelated page xmin values remain unchanged.
- [Operator and adapter contract](../../../docs/dated-writer.md) specifies
  the Git/file/SQL sequence, standalone commands, compatible SQL guard backup
  and restore, reversal and the integration boundary for lor-dwp5/lor-sknk.

Validation: 26 isolated dated tests, 20 unchanged topic writer tests,
21 unchanged page/memory/API tests, all 425 pure tests, typecheck,
`git diff --check` and `atelier check` pass. Process-death tests cover
activation and first creates before publication, after the durable journal,
after the ref, after files, during SQL projection and after commit. Tests
also restore the dedicated schema from pg_dump, reinstall its public-table
triggers, rebuild into a relocated ordinary Git checkout from a local bundle,
and exercise the actual operator CLI. No migration replay or heavy build ran.

The 75-page/88-version fixture plus ten later saves measured approximately
463 ms enrollment, 16 ms per gated read, 84 ms per save, 199 ms reopen and
260 ms rebuild on this host. These are process-recovery measurements, not
power-loss or unbounded-history guarantees. Cached snapshots grow with Git
history. Only dedicated disposable databases, fictional temporary vaults and
local bundles were used; no owner data, settings, service or outbound send.

The real anchored vault-file adapter and raced-draft recovery remain lor-dwp5;
serving/client activation and consumer/browser comparisons remain lor-sknk.
The operator API refuses a missing adapter and the disposable adapter refuses
non-test databases. Neither is an installation switch for the running app.
Submitted for independent review; no child agent, push or merge was performed.

### Responses

- 1-9eks.1: fixed in 610c833c0496f17428cd0a57edd2245ee517b026
- 1-9eks.2: fixed in 610c833c0496f17428cd0a57edd2245ee517b026
- 1-9eks.3: fixed in 610c833c0496f17428cd0a57edd2245ee517b026

### After the first review

The extra date and the renamed membership row both reproduced. A restore
now compares all dated IDs and slugs with the recorded projection before
installing protections. The operator refuses malformed commands and
checks saved draft bytes before loading an adapter. An active session,
a stale import and a repeated create give distinct reasons to keep a
draft. The two parts of 1-9eks.4 also have regression tests in 610c833c.

Merging the existing clients exposed four failures. The shared trigger
had changed the message that old topic clients translate into a refusal.
The topic trigger now retains that contract. With both sets of clients,
32 dated, 25 topic, 21 memory and API, and 425 unit tests passed along
with typecheck and repository checks. These are isolated rehearsals.
