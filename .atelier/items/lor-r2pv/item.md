---
schema: atelier.item
schema_version: 3
id: lor-r2pv
title: Exercise topic editing and existing readers through a writer change and reversal
status: in_review
mission: lor-c4tz
labels: []
priority: medium
blocked_by:
- lor-a27b
implementers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3Af3c70810-6d89-4f00-9c1d-e8b12d9cc7b2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T19:46:31.483Z
---

## Goal

The existing readers present the same authored page and citations before,
during and after the rehearsal. An editor cannot silently write to the
wrong copy or lose the text of a refused edit.

## Ready for review

- [x] Drive the existing page API and CLI, editor and history handlers,
      local and global search, changes and recent context against the
      isolated writer from lor-a27b. Use an authored page with sparse
      versions and links both to and from a page outside the group.
      Compare body, title, version, attribution, link targets, history,
      diff, search hit, change and context before and after an edit,
      restart, rebuild and reversal. Distinguish legitimately changed
      fields. Verify the selected page cannot activate in the digest.
- [x] Exercise a real UI save and an agent replacement, conflict from
      the stale base, append with a stable ID, find, revert and take-back.
      Implement operation_id and --operation-id per decisions.md. Verify
      acknowledgement, replay, changed input and missing-key responses.
      Verify that an unsupported operation refuses before publication.
      Show the editor keeps the exact draft on a failed write and gives
      a way to reread after a conflict. No automatic retry of a lost append.
- [x] Test a disconnected writer and an older unconfigured client, plus
      ongoing writes to an unrelated page. Gate reads in the trial server
      and direct handlers even with jobs off. Test restart and same-process
      failure after Git publication. No enrolled edit can bypass
      Git. Keep generated pages, guidance, capture, seed and operational
      records working without enrollment.
- [x] Add a focused browser test with a fictional enrolled topic. Drive
      the real editor through a save, a lost response, a competing edit,
      a stale-base refusal and reread. Check the exact unsaved textarea
      contents and the retained history and change feed after an amend.
      Keep test database and network guards in place.
      Run affected suites, typecheck and repository checks. Document
      how to repeat the rehearsal, what needs comparison at a real switch,
      remaining client gaps and the recovery and rollback procedure.

## Scope

Use the ordinary read and save paths, with explicit test-only wiring.
No live registration or settings. Do not replace the editor, change
routing for other groups, or start any background delivery.


## Report

The opt-in trial now uses the existing API, CLI, editor and reader functions.
Normal startup registers no writer. A generic pool/slug registry selects
independent writers for disjoint groups, preserves the core page signatures,
and holds freshness through complete Notes/history/graph reads, page reads,
local/global search, changes and context. Revert and take-back save through
the selected writer with the checked head. Digest or unsupported changes
refuse before publication. New pages and unrelated writers remain ordinary.

PUT operation_id and CLI --operation-id reach the writer unchanged. Tests
exercise normal acknowledgement, published/reused/missing-ID refusals,
dry-run, find and later append retry through the client adapter against
rebuilt history. Without a selected writer an operation-ID guarantee refuses
with HTTP 409 / CLI exit 6. The database guard still prevents old clients
from writing enrolled rows; the current client explains that guard refusal.

The real browser uncovered a draft-loss cause: focusing a dirty page while
Git was disconnected ran a failed loader and unmounted the editor. Dirty
focus now rereads in place, and a save defers route refresh while newer text
is pending. The exact draft survives both refused saves and focus rereads;
it saves unchanged after reconnecting. The error UI provides an explicit
reread action. No append is retried automatically.

Validation used only fictional pages, the supplied pre-migrated source and
rebuild test databases, and disposable Git directories. HTTP stayed on
loopback port 3983 and the source database. The rebuild comparison used
direct existing readers/client adapters, with source clients drained.
The writer/client suite passed 25 tests; the unchanged page/memory/API suite
passed 21; the pure suite passed 425. Typecheck, git diff --check and atelier
check passed. The real browser trial passed after the final editor change:
UI amend retained [6,4,1], the lost reply kept the exact draft without retry,
the stale save preserved the competing edit until deliberate resolution,
and final history was [9,8,7,4,1] with the v9 change item. A separate real
Git-disconnection/focus trial passed and its exact draft saved on reconnect.
Browser JSON and a final screenshot were retained outside the checkout.

The source/browser server was stopped and its latest accepted rows were
returned to the ordinary writer; trial guards were removed and Git kept.
The docs explain repeatable setup, comparisons, reconciliation, rebuild,
reversal and limits. Collection reads containing the enrolled group refuse
when it cannot be verified; unrelated direct page reads/writes keep working.
Raw SQL/unregistered readers cannot attest freshness and must be drained.
No production registration, migration, build, external delivery or live
system change was performed. The dev server printed existing TanStack
inputValidator deprecations and a missing-CSRF-middleware warning; those
application-wide issues are outside this bounded writer rehearsal and are
reported to the owning thread for follow-up.
