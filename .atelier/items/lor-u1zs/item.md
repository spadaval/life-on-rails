---
schema: atelier.item
schema_version: 3
id: lor-u1zs
title: Verify both histories through ordinary readers, outages and topic reversal
status: building
mission: lor-kpru
labels: []
priority: medium
blocked_by:
- lor-jryt
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A226d577f-b526-4212-8387-91077043d4be
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T02:28:45.043Z
---

## Goal

Show an operator exactly which callers work with two groups, how the
histories survive a clean restore and how a topic can safely return to LoR.

## Ready for review

- [x] Run a reproducible, guarded local rehearsal with one disposable
  topic group and an active dated installation. Include mixed links,
  history spanning a title change and non-contiguous versions, microsecond
  provenance, CRLF, Unicode and head and historical bodies over 128 KiB.
- [x] Exercise actual Notes data, page, search, history, backlink, graph,
  changes and context paths, API and CLI. Prove first date creation and
  existing-topic saves. Check loss of either store. No fallback may expose
  a stale row. Verify ordinary and scoped edits and a mounted dated draft.
  Include one operator-repeatable UI exercise.
- [ ] After startup, leave both groups ahead of SQL, in either publication
  order. Verify the lag with raw SQL. The first gated call must be
  getNotes. Assert both new heads in the same response, without preflight
  repairing either. Implement the exact Notes outage matrix in decisions.md.
  Keep dirty topic and dated editors through focus refresh and a refused
  save. Assert CodeMirror bytes, no stale remount and exactly one edit in
  history after recovery. Test both repositories independently and together.
- [x] Quiesce fixture writers, capture SQL and both private refs, dated
  files, a saved draft, markers and receipts. Verify checksums before a
  clean isolated restore without the sources. Compare all enrolled heads,
  history and provenance, test missing pieces and prove a further write.
- [x] Reverse only topics after a later edit, verify history exactly and
  try a stale writer. Confirm ordinary topic writes and journal saves
  still work. Check both repositories for collateral changes.
- [x] On the restore, retry one identified save per group. Verify the
  original receipts and no added versions. Compare draft bytes and session
  before and after topic reversal. Test direct SQL refusal for a date,
  stale topic handles, coordinator detach, dated-only re-registration and
  edits to the ordinary topic and a different date.
- [x] Document counts, observed client behavior, exact repeat instructions,
  data boundaries, refusals and remaining adoption blockers. Include the
  distinction between this matched trial and the production dated backup.

## Scope

Build on lor-jryt. Use synthetic, isolated Linux fixtures only. Existing
test helpers may be shared. Keep trial setup and registration out of normal
boot. No changes to an installed service, membership policy, active
assistance, regular backup scope or live configuration.


## Report

Notes now verifies both groups together and can degrade through the explicit
mixed coordinator's scoped-read capability. A dated-only outage returns
ordinary pages and verified topics; a topic-only outage returns ordinary
pages and verified dates; both outages return ordinary pages. Every list,
selected view, history, diff, backlink, graph edge and missing-target
suggestion excludes unavailable members. Unknown errors propagate. The
standalone topic refusal and dated-only fallback contracts remain intact.

A previously mounted head editor for either group retains its document and
merge base across scoped refresh. History, connections and author decorations
are cleared while that head is unavailable. Fresh navigation, Graph and a
numbered version cannot remount its cached head. Inline links distinguish
unavailable from unwritten, and cached search snippets follow the filtered
index. An editor preserves the exact base, bytes and operation identity of an
unacknowledged save; the shared saveNote handler accepts only an exact writer
receipt as acknowledgement. Ordinary SQL editing keeps its existing path.

Automated client checks make getNotes the first gated operation after both
pending publications, in either order, and confirm both heads in one response
against raw SQL lag. They exercise actual Notes, page/history, search, graph,
changes, context, API and loopback CLI paths, every outage combination,
healthy scoped and ordinary writes, first date creation, exact receipts and
mismatched retries. The two-database writer command has no new database
requirement. Unsafe fixture imports refuse before a sentinel env can load.

A separate matched recovery command captures full SQL, both private refs,
markers, dated files, saved draft/session and receipts under both writer
locks. It verifies all six artifacts against a separately retained manifest
fingerprint, refuses seven missing pieces and an altered artifact, removes
both source repositories and restores independently. Two enrolled heads and
both historical bodies exceed 128 KiB. Full snapshots preserve historical
titles, sparse versions, Unicode, CRLF and microsecond provenance. Both
version-5 receipts retry without new versions. Topic-only reversal preserves
dated history, files, draft and session, refuses both old topic handles,
detaches the coordinator, re-registers dated-only serving, permits ordinary
topic version 7 and another date, and retains direct SQL/date draft guards.
The capture checks both source indexes and unrelated writing for collateral
changes. Production dated backup behavior and scope are unchanged.

Validation passed: 37 mixed writer/client/guard checks, 1 separate matched
recovery check, 27 topic checks, 103 dated/serving/backup checks, 439 pure
checks, TypeScript, diff whitespace and Atelier record validation. Tests used
only the three authorized pre-migrated ordinary-owner databases and synthetic
repositories. The first mixed run hit a runtime-replacement stall and a test
timeout; the unchanged timeout passed on rerun. Two obsolete test
expectations were corrected (existing API create returns 200, and mixed Notes
now degrades when the topic schema is missing). No retry or timeout was added.

Checklist line 3 is intentionally open for the lead's real isolated browser
checks. The automated getNotes-first/outage/save assertions pass; CodeMirror
instance and byte retention after BOTH focus reads, refused saves, no stale
remount and exactly one recovered UI edit are not claimed from unit tests.
The lead coordinates those UI checks and the off-host production build.
`docs/mixed-page-writer.md` gives the operator exercise; the guarded fixture
uses /tmp/lor-mixed-ui-* and loopback :3985. Its browser helper waits for both
getNotesFn and pageHeadFn responses before asserting the retained editor.

No live configuration, enrollment, assistance, backup behavior, external
network, service, regular browser profile, build, push or merge was changed.
Independent review, browser evidence and integration remain with the lead.
