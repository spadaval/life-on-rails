---
schema: atelier.item
schema_version: 3
id: lor-a27b
title: Publish a recoverable topic revision before acknowledging its database view
status: changes_requested
mission: lor-c4tz
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A0920fa99-c64b-41ef-82c1-ca6072113245
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T19:46:31.035Z
---

## Goal

An operator can author existing topic pages through a local Git writer
and rebuild the database view after an interrupted save. No successful
edit depends on the continued existence of that view.

## Ready for review

- [x] Add an opt-in rehearsal on an explicit local test database and a
      disposable Git checkout. Refuse application defaults, live database
      names, an implicit root and unsafe paths. Keep the default app and
      original archive behavior. Use fictional data only.
- [x] Enroll the group in decisions.md. Refuse extra eligible
      rows outside the fixture. Pin the complete snapshot including
      IDs, sparse history, titles, exact bodies, six-digit timestamps and
      provenance. Use ordinary Markdown and a private ref. Prove another
      process cannot write enrolled rows or history around the guard.
      Keep unrelated writes, dirty files, HEAD and the exact index intact.
- [x] Exercise real page replacements, append, find, dry run, no-op and UI
      amend through one writer. Preserve base checks, diff, warnings,
      version gaps and the previous Git commits. Retry the same operation
      ID after an intervening edit and after rebuild. Refuse changed input
      under that ID. Race two editors. Use the tree and receipt contract
      in decisions.md. Prove an interrupted UI amend preserves both Git
      commits and the exact retained rows on rebuild.
- [x] In fresh processes interrupt before and after ref publication and
      after database commit. Prove the acknowledged edit and any published
      edit survive once, including a lost append reply. Check ref races,
      missing Git, malformed state and divergent rows. Expose a freshness
      check for clients. Fail closed after an in-process projection error
      until reconciled.
- [x] Rebuild from the published Git objects into an empty group. Test an empty
      database, unrelated rows and ID or slug conflicts. Compare
      all enrolled rows and versions including CRLF and Unicode. Switch
      back after a later edit. Check unrelated rows, old snapshot and single
      writer ownership. Run and document the isolated command and tests,
      typecheck and repository checks.

## Scope

Implement the writer, ownership boundary, recovery and reversal, including
a callable edit path for lor-r2pv. Keep changes to the existing page store
small. No production enablement, schema migration, service restart, branch
switch in the capture repo or new external publishing route.


## Report

A topic edit now has a durable Git publication before its SQL view can be
acknowledged. The opt-in writer in `scripts/topic-writer.ts` reuses the real
page transaction, keeps receipts through sparse history and UI amends, and
reconciles every gated request against the pinned Git chain. The default
application and existing archive behavior are unchanged.

The fictional rehearsal installs ownership only in a verified dedicated
local test database. Another process cannot change enrolled pages/history,
move their identities, activate the digest, delete them or truncate their
tables. Ordinary reads and unrelated writes continue. Git plumbing leaves
HEAD, dirty files and the exact index unchanged. Rebuild restores every
non-derived field, including microseconds, CRLF, Unicode and provenance.
Reversal compares the latest published rows before handing writes back;
it never returns to the enrollment snapshot.

Validation:

- `pnpm test:topic-writer`: 17 tests passed. Fresh processes die before/after
  ref publication, after SQL commit and during enrollment. Lost append
  replies, interrupted UI amend, competing editors, ref races, malformed
  metadata, missing Git, actual SQL projection failure, rebuilt receipts,
  collisions, cross-group links and reversal after a later edit are covered.
- `pnpm test:topic-memory`: all 21 existing page/memory/API tests passed.
  This explicit pre-migrated configuration verifies the rehearsal source
  before running the unchanged suite. The standard DB runner first refused
  while trying to replay an enum migration on the already prepared schema;
  no migration history was rewritten and no test was skipped.
- Focused wiki/merge suites: 17 tests passed with one worker.
- `pnpm typecheck`, `git diff --check` and `atelier check` passed.

The callable adapter interface and repeatable commands are in
`docs/topic-writer.md`: `enroll`, `open`, `update(input, operationId?)`,
`read(callback)`, `ensureFresh`, `status`, `rebuild`, `reverse`, `teardown`
and `close`. The read gate holds the writer lock through the callback.
After publication, errors identify the durable edit rather than inviting
another append. The tests clean up their own guards and disposable repos.

API/CLI/editor routing, operation-ID options, revert/take-back wiring and
the browser trial remain in lor-r2pv. Raw SQL reads cannot attest freshness;
privileged database owners can deliberately bypass coordination guards.
This is a bounded local rehearsal, with full-chain validation per request.
Do not serve both database copies against the same ref. Power-loss testing,
manual Git rewrites and production activation remain outside this item.
No host configuration, service, live access, external delivery, heavy build, subagent,
push or merge was used. Independent review is left to the launching lead
at submission, as requested.

### After the first review

Five checks failed before the fixes. A valid unrelated slug that ended
in a slash blocked enrollment. An unrelated update between the page and
history queries made the reader reject an unchanged group. Missing or
damaged Git data and a competing ref update could surface as input errors.

The writer now selects owned rows in SQL, filters the enrollment inventory
before validation and tests rebuild collisions by ID and slug. It returns
a storage refusal for bad Git and manifest state while preserving caller
validation and the receipt for a published edit. The 20 writer, 21 memory
and 28 archive checks passed in isolated databases, as did typecheck.

### Responses

- 1-2x5g.1: fixed in a70f814e8fcf9d8b01b5fe43ecd76b171757f676
- 1-2x5g.2: fixed in a70f814e8fcf9d8b01b5fe43ecd76b171757f676
