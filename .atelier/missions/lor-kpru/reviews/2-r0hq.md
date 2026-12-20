---
schema: atelier.review
schema_version: 3
round: 2
commit: 3bf3fe1d49f1ae00f8393ce4c4e1ad7a9469dad1
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Aa016d2a6-dea0-4f0f-81b5-9b4907c3d502
model: null
verdict: approve
created_at: 2026-12-20T02:43:01.202Z
---

## Summary

Reviewed the revised plan of mission `lor-kpru` at `3bf3fe1d49f1ae00f8393ce4c4e1ad7a9469dad1` (`mission.md`, `decisions.md`, `lor-jryt`, `lor-u1zs`, and `lor-6a6z`) and the revision diff (`0a2ac04d..3bf3fe1d`) against both round-1 review sets (`1-du5q.md` and `1-mu2s.md`) and the relevant repository source (`src/server/memory/client.ts`, `notes.ts`, `pages.ts`, `context.ts`, `changes.ts`, `search.ts`, `datedServing.ts`, `src/routes/notes.tsx`, `src/server/functions/memory.ts`, `src/server/api/v1.ts`, `src/server/review.ts`, `src/server/graph.ts`, `src/server/device.ts`, `src/server/channel/channel.ts`, `scripts/page-writer-core.ts`, `scripts/topic-writer.ts`, `scripts/dated-writer.ts`, `scripts/dated-backup.ts`, `scripts/page-archive.ts`, `runner/launch.mjs`, `tests/topic-client.browser.mjs`, `tests/topic-writer/clients.test.ts`, and `tests/dated-writer/backup-postgres.test.ts`).

I did not read any other round-2 review file before recording this verdict. Per review constraints, this was a static repository-file review only: no builds, tests, database commands, services, or network calls were executed.

All eight carried round-1 findings (`1-du5q.1`–`4` and `1-mu2s.1`–`4`) are addressed cleanly in `decisions.md` and the three items, with no remaining `fix now` blockers. One `Useful` (`defer`) note is recorded below for `lor-u1zs` implementation hygiene.

## Finding 1: Critical: Notes outage fallback and focus refresh fail when both groups are registered, breaking dated-outage and draft preservation
Recommendation: fix now
Was: 1-du5q.1
Response: fixed in 4b3e1136aff0ad69dbec97c4e26980e791af38f0
Now: fixed

`decisions.md` ("How Notes degrades") now defines the exact three-case `/notes` outage matrix (dated-only, topic-only, and both-store outages), scoped transactions per healthy group, full view/link/graph/history filtering, distinct banners, and mounted-editor retention across focus refresh and refused saves without stale remounts. `lor-u1zs` Ready for review #3 explicitly assigns implementing and testing that matrix.

## Finding 2: Critical: `client.ts` read/create routing cannot isolate single-group reads or handle non-dated creates through one registration
Recommendation: fix now
Was: 1-du5q.2
Response: fixed in 4b3e1136aff0ad69dbec97c4e26980e791af38f0
Now: fixed

`decisions.md` ("How each operation selects a writer") and `lor-jryt` Ready for review #5 specify adding the optional trusted single-slug second argument to `PageWriter.read`, forwarding `slug` from `withPageRead` (with multi-slug callers omitting it), keeping `listPages` conservative for all prefixes including `topics/`, delegating `create` only for valid dates, preserving the duplicate-topic refusal (`page-exists`) for enrolled topics, and keeping new topics on ordinary SQL. All existing single-slug callers (`readPage`, `pageHistory`, `revertPage`, `pageAuthors`, `takeBackVersion`, `pageHeadFn`, `/day`, `today.ts`, `review.ts`) already pass `slug` to `withPageRead`.

## Finding 3: Important: Mixed-read lock-then-reconcile ordering risks AB-BA deadlock, and `PageWriter.guards` currently skips topic triggers
Recommendation: fix now
Was: 1-du5q.3
Response: fixed in 4b3e1136aff0ad69dbec97c4e26980e791af38f0
Now: fixed

`decisions.md` ("How each operation selects a writer") and `lor-jryt` Ready for review #5 now require holding both advisory locks `(190027, 1)` and `(190027, 2)` before any mixed reconciliation, page table read, or row lock; verifying all four enabled topic guard triggers on both tables; clearing each group's transaction-local write GUC immediately after its repair; and verifying with independent SQL that a failed second repair rolls back the first SQL projection before any fallback or retry.

## Finding 4: Important: `lor-6a6z` leaves incompatible subject bindings, `"on both sides"`, and server launcher coverage ambiguous against existing code
Recommendation: fix now
Was: 1-du5q.4
Response: fixed in 4b3e1136aff0ad69dbec97c4e26980e791af38f0
Now: fixed

`lor-6a6z` Ready for review #1 and #3 and `decisions.md` ("Which claims a restored copy supports") align refusal checks with `scripts/page-archive.ts` and schema FKs (missing/wrong-table IDs, dual and duplicate bindings) while recording wrong-kind semantic subject mismatch as a limitation, clarify `"on both sides"` as comparing source SQL against restored SQL, define `"generated"` as a morning brief while flagging unknown slugs, and include `src/server/channel/channel.ts`'s handoff and workspace/thread-start paths alongside the four timer runners.

## Finding 5: Important: Make a real mixed read encounter both pending saves
Recommendation: fix now
Was: 1-mu2s.1
Response: fixed in 4b3e1136aff0ad69dbec97c4e26980e791af38f0
Now: fixed

`lor-u1zs` Ready for review #3 requires leaving both groups ahead of SQL in either publication order after startup, confirming the lag with raw SQL, making `getNotes` the first gated call without preflight repair, and asserting both new heads in that single response. `lor-jryt` Ready for review #5 adds the companion failed-second-repair rollback check against independent SQL.

## Finding 6: Important: Exercise a dirty topic editor through a focus refresh
Recommendation: fix now
Was: 1-mu2s.2
Response: fixed in 4b3e1136aff0ad69dbec97c4e26980e791af38f0
Now: fixed

`lor-u1zs` Ready for review #3 and `decisions.md` ("How Notes degrades") explicitly require keeping both dirty topic and dirty dated editors mounted across focus refresh and refused saves, asserting exact CodeMirror bytes, no stale remount, and exactly one edit in history after recovery, testing both repositories independently and together.

## Finding 7: Important: Verify receipts and journal protection on the restored copy
Recommendation: fix now
Was: 1-mu2s.3
Response: fixed in 4b3e1136aff0ad69dbec97c4e26980e791af38f0
Now: fixed

`lor-u1zs` Ready for review #6 and `decisions.md` ("Which claims a restored copy supports") require retrying one identified save per group on the restore to verify original receipts and no added versions, comparing saved draft bytes and session across topic reversal, testing direct SQL refusal for a date, checking stale topic handles before detaching the coordinator and re-registering dated-only serving, and verifying ordinary topic and other-date saves afterward.

## Finding 8: Important: Distinguish selecting the agent page from trusting its contents
Recommendation: fix now
Was: 1-mu2s.4
Response: fixed in 4b3e1136aff0ad69dbec97c4e26980e791af38f0
Now: fixed

`lor-6a6z` Ready for review #3 and `decisions.md` ("Which claims a restored copy supports") pin the approved fictional `agent` bytes and digest membership for the clean restore, demonstrate on a separate imported copy how an altered `agent` body flows into both `getContext` and `taskContextMarkdown`, require refusing adoption on mismatch, and keep all launchers stubbed with external actions disabled.

## Finding 9: Useful: Preserve standalone `TopicWriter` `getNotes` refusal and note `lor-u1zs` UI/server scope
Recommendation: defer

`lor-u1zs` Ready for review #3 requires implementing the multi-group `/notes` outage matrix and dirty-editor retention in `src/server/memory/notes.ts`, `src/routes/notes.tsx`, and an optional scoped-fallback hook on `src/server/memory/client.ts` (since `PageWriter.read` omits `slug` for multi-slug reads), though `lor-u1zs`'s `Scope` paragraph still mentions only fixtures and test helpers. Meanwhile, `tests/topic-writer/clients.test.ts:190-192` requires `getNotes` to continue rejecting with `topic-writer-unavailable` when only a standalone `TopicWriter` (not the dual coordinator) is registered, which `lor-jryt` Ready for review #6 keeps green. During `lor-u1zs`, gate the multi-group scoped fallback on the dual coordinator's scoped-fallback capability so standalone `TopicWriter` and dated-only single-writer contracts stay intact.
