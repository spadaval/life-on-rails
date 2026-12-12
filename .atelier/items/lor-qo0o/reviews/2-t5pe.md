---
schema: atelier.review
schema_version: 3
round: 2
commit: add7729d89f8ee40c2f24a725a8d157500c1e984
reviewers:
- thread:delegated-task:command%3Amcp%3A2a6210b9-f0a7-45fe-b909-c440b2a890f3%3Adelegate-task%3A0a401e12-11cd-4b9b-86a1-df9526527953
model: gpt-6.1-sol
verdict: changes
created_at: 2026-12-12T19:31:36.683326138Z
---

## Summary

Checked the five carried findings and the commits from `d08fbf134f5d31e2b17b2e8f3a8e5b3d7b94ecc7` through `add7729d89f8ee40c2f24a725a8d157500c1e984`, including their migration, documentation and regression tests. Findings 1, 2, 3 and 5 are fixed. Finding 4's exact replay now works, but its fix still discards supported historical time when the submitted intervals are regrouped or extended.

Validation: `pnpm typecheck` passed; `pnpm test` passed all 282 tests; `pnpm test:db` passed all 197 tests, running one database suite at a time. `git diff --check` passed. Two additional reproductions against `life_on_rails_test` establish the remaining archive problem below. Their synthetic projects and observations were removed afterward. The canonical evidence comparison also fixes the previous round's deferred Finding 6, with full-row equality covered by a passing regression.

No live records, deployment, service restart or phone installation. I did not rerun the screen verification: these commits change server behavior and the dashboard's Undo input schema, which the database tests exercise through its real JSON/Zod boundary. This round does not reassess code or requirements unchanged since round 1.

## Finding 1: Critical: Recreating a queue entry reuses the revision and lets a stale run discard new evidence
Recommendation: fix now
Was: 1-dnzi.1
Response: fixed in cfa61ec93a8d64ed62698257fa8ff2942b2063b7
Now: fixed

Queue entries now receive a fresh token on insertion and every update. The revision includes that token, and clearing checks it. The passing regression queues day eight, clears it, queues it again, and proves the old revision is refused without losing the new pending day.

## Finding 2: Important: Dashboard Undo drops the provenance and exclusion fields from a deleted inference
Recommendation: fix now
Was: 1-dnzi.2
Response: fixed in cfa61ec93a8d64ed62698257fa8ff2942b2063b7
Now: fixed

`blockSnapshotSchema` now preserves `exclusions` and `inference`. The passing regressions JSON-round-trip delete snapshots through that schema, restore provenance, remove the exclusion, and prove an untouched restored inference can subsequently be withdrawn.

## Finding 3: Critical: Existing evidence writers outside device ingest never queue their changed days
Recommendation: fix now
Was: 1-dnzi.3
Response: fixed in cfa61ec93a8d64ed62698257fa8ff2942b2063b7
Now: fixed

`recordObservation` atomically queues admitted evidence's dates with its insert or extension, covering the existing WhatsApp, sent-mail and channel writers. Calendar sync queues changed events' old and new dates and cancelled events' dates in their transactions. Passing regressions cover older outgoing messages, incoming/agent exclusions, moved events, cancellation, unchanged polls, and device uploads and extensions.

## Finding 4: Important: Archiving a project makes its unchanged historical reconstruction impossible to replay
Recommendation: fix now
Was: 1-dnzi.4
Response: fixed in cfa61ec93a8d64ed62698257fa8ff2942b2063b7
Now: kept

The original exact-input replay succeeds now, but the archive fix still loses the historical time it promises to preserve. `src/server/attribution/reconstruct.ts:331-340` matches existing blocks only by their exact start, end and intent and withdraws everything unmatched. The new archived-intent check at lines 358-361 then refuses every replacement piece, including seconds that this project already had.

I reproduced both cases through `createIntent`, `reconstructDay` and `deleteIntent` against the test database, using synthetic owner-message evidence on 2026-09-14:

1. Reconstruct 09:00-09:10, archive its project, then resend the same supported historical seconds as 09:00-09:05 and 09:05-09:10. The result is `withdrawn: 1`, `added: 0`, `inferred_s: 0`; both halves are reported as `archived`. No new time was requested, but all ten minutes disappear.
2. Start again with 09:00-09:10, archive the project, then add a supporting 09:20 message and submit 09:00-09:20. The result again withdraws the original block and leaves zero counted minutes. Refusing the additional ten minutes also deletes the ten already counted.

The new test covers only an unchanged exact-boundary slice and a separate disjoint request for new archived time, so it misses both cases. Preserve supported overlap with the archived project's existing inferred intervals when matching the new plan, and refuse only additional seconds. Continue to allow withdrawal of genuinely unsupported or reassigned seconds. Add regressions for regrouping and extending an archived interval, alongside another project's revision on the same day. This remains an Important fix-now finding because a routine replay after delayed evidence silently deletes valid project history.

## Finding 5: Important: Splitting an inferred block loses the right half's evidence and explanation
Recommendation: fix now
Was: 1-dnzi.5
Response: fixed in cfa61ec93a8d64ed62698257fa8ff2942b2063b7
Now: fixed

Splitting copies the original inference row to the right half, retaining the evidence and explanation while the changed bounds/commitment protect both halves. The passing regression checks both day reads, empty and repeated reconstruction, and deletion/Undo of the right half through the dashboard schema.
