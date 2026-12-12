---
schema: atelier.review
schema_version: 3
round: 1
commit: d08fbf134f5d31e2b17b2e8f3a8e5b3d7b94ecc7
reviewers:
- thread:delegated-task:command%3Amcp%3A22025738-6863-46a5-a74f-a14c115b6a7e%3Adelegate-task%3Ae2d169ab-072a-4290-98a2-c1ef431c1252
model: gpt-6.1-sol
verdict: changes
created_at: 2026-12-12T19:19:09.992238966Z
---

## Summary

Changes requested. Supported subintervals, interval precedence, ordinary owner corrections, seven-day selection and basic delayed phone uploads work, but queue revisions can be reused, dashboard Undo loses reconstruction state, and some admitted evidence never queues a day.

- **Complexity: high.** This adds persistent inference ownership, exclusions and a queue, and changes the contract shared by time writers, fill, the CLI, the API and the nightly agent.
- **Value: high.** Accounting for supported time inside mixed blocks and empty stretches is necessary for the item's outcome.
- **Risk of merging: high.** Failures can silently discard pending evidence or change historical hours. Reverting the code alone would not undo those data changes.

The value warrants the subsystem and its size. I found no smaller change that meets the stated outcome and correction requirements.

I reviewed `main...d08fbf134f5d31e2b17b2e8f3a8e5b3d7b94ecc7`, its migration and documentation, the existing time/fill/undo writers, and the submitted verify-server day reads, run results and screenshot. Independently, `pnpm typecheck`, `pnpm test` (282 tests), `pnpm test:db` (191 tests, one database suite at a time), and `git diff --check` passed. I reproduced the findings below against `life_on_rails_test`, using the actual write helpers and the dashboard's exported snapshot validator. Reproduction scripts are `/tmp/lor-qo0o-review-repros.mts` and `/tmp/lor-qo0o-review-source-queue.mts`; run them from this checkout with `DATABASE_URL='postgres:///life_on_rails_test?host=/var/run/postgresql' LOR_TZ=America/Los_Angeles pnpm exec tsx <script>`. The first script resets the test database.

I did not modify live data, deploy, restart lor-web, install to a phone, or activate the live agent-page instructions. I inspected the submitted screenshot but did not independently drive a browser. Activation remains unverified as intended.

## Finding 1: Critical: Recreating a queue entry reuses the revision and lets a stale run discard new evidence
Recommendation: fix now

`src/server/attribution/reconstruct.ts:154` hashes only the queue generation, while `src/db/schema.ts:337` starts every new entry at 1. A successful run deletes that entry at `reconstruct.ts:361`, so the next upload can recreate exactly the revision an older reader holds. This breaks Done when 3's requirement that older pending days be processed without lost work, and Done when 4's stale-input protection.

The `QUEUE_ABA` reproduction queues day eight, saves its revision, successfully reconstructs it with `[]`, uploads a different phone session for that day, and then submits the original revision and `[]`. The original and new revisions are identical. The stale request succeeds and changes `pendingDays().older` from `["2026-12-04"]` to `[]`, despite never having read the second upload. Because the day is outside the routine window, its new evidence will not be reconsidered. These sequential calls reproduce a possible interleaving of two readers; no timing assumption or forced database mutation is needed.

Give each evidence revision an identity that cannot be reused when its queue entry is cleared and recreated. Add a regression proving this old request is refused and the newly queued day remains pending.

## Finding 2: Important: Dashboard Undo drops the provenance and exclusion fields from a deleted inference
Recommendation: fix now

`src/server/attribution/blocks.ts:365` adds `exclusions` and `inference` to `BlockSnapshot`, but `src/server/functions/today.ts:135` does not accept either field in `blockSnapshotSchema`. Zod strips them before the dashboard's `undoBlockFn` calls `undoBlockChange`. The new reconstruction test calls the helper directly and therefore misses the actual dashboard boundary.

In the `UI_UNDO` reproduction, `deleteBlock` returns both fields; a JSON round trip through the real `blockSnapshotSchema.parse` removes both. Undo restores the counted block with `inference: null`, leaves one exclusion behind, and a subsequent reconstruction with `[]` reports zero withdrawn while that block stays counted. The restored block has become permanently protected instead of being the untouched inference it was before deletion. This contradicts the Report's claim that Undo restores the block and its provenance and removes the exclusion.

Extend the dashboard's snapshot schema to preserve and validate both optional fields. Test delete and Undo through this schema, then verify the exclusion is gone, provenance is restored and an ordinary withdrawal can remove the restored inference.

## Finding 3: Critical: Existing evidence writers outside device ingest never queue their changed days
Recommendation: fix now

Done when 3 says, "New or changed evidence queues affected local dates regardless of age." The only evidence-writer call to `queueDays` is in `src/server/device.ts:100`. Existing WhatsApp imports (`src/server/whatsapp/import.ts:118`), calendar updates and mail writes do not queue dates or change their revision. These sources are still admitted as reconstruction evidence. The Report and spec acknowledge the omission, but documenting it does not satisfy the Done when line.

The second reproduction script imports a synthetic encrypted WhatsApp backup containing six messages on day eight, including two outgoing owner messages. `importWhatsapp` reports six stored observations, but `pendingDays().older` stays empty and the day's revision is unchanged. That delayed upload is never selected by the routine seven-day scan. This uses the existing importer and test fixture, with a temporary directory and synthetic key; no live backup or credential is used.

Queue affected dates when admitted evidence is inserted or changed through the existing writers, in their write transactions. Cover an older non-device-ingest upload and changed calendar evidence as well as the phone path. If this requirement is intentionally not being built, it needs the mission lead's ruling rather than a checked Done when line with an exception in the Report.

## Finding 4: Important: Archiving a project makes its unchanged historical reconstruction impossible to replay
Recommendation: fix now

`src/server/attribution/reconstruct.ts:277` requires every submitted intent to be unarchived, even for a slice that exactly matches an existing inferred block. Archiving preserves historical time elsewhere in LoR (`deleteIntent` deliberately archives an intent with history), but the nightly must resubmit all inferred slices each time or they are withdrawn.

The `ARCHIVE` reproduction infers ten minutes, archives that project with `deleteIntent`, and repeats the unchanged slices. Reconstruction fails with `no live intent`. Omitting that project so the rest of the day can be processed withdraws its ten historical minutes. The ordinary action of archiving a finished project thus forces either a recurring whole-day failure or lost history, without any change in the evidence.

Allow valid historical inference on archived intents to survive routine reconstruction, while preserving the intended restriction on new attribution to an archived intent. Add a mixed-day regression with an archived project's existing time and another project's changed evidence.

## Finding 5: Important: Splitting an inferred block loses the right half's evidence and explanation
Recommendation: fix now

The existing `splitBlock` path in `src/server/attribution/blocks.ts:469` copies the origin, label and commitment into the right half, but never copies its `time_inference` provenance. This new origin makes that omission visible: the right half remains counted as `inferred` while `getToday` returns `inference: null`. Its T3 citations, source and reason are lost. The UI exposes Split on inferred blocks, so this is a normal owner-correction path, not a fabricated database state.

The `SPLIT_PROVENANCE` reproduction splits a ten-minute inference at 09:05. The left half retains its explanation with `owned: false`; the right half has no explanation at all. A deleted-and-restored right half cannot recover it either. Preserve the original provenance for both descendants while keeping both protected from later reconstruction. Test their day reads, repeat reconstruction and delete/Undo.

## Finding 6: Useful: Identical evidence is rewritten on every replay because JSONB changes object key order
Recommendation: defer

`src/server/attribution/reconstruct.ts:335` compares evidence with `JSON.stringify`. PostgreSQL JSONB returns object keys in a different order from the input objects, so semantically identical evidence compares unequal. The `REPEAT_WRITES` reproduction resubmits exactly the same slice: it reports one kept block and stable totals, but changes both rows' `updated_at` and replaces `time_inference.source_ref` with the second nightly thread. Observation-backed evidence also takes the delete-and-reinsert link path unnecessarily.

The Report's stronger claim that an unchanged repeat writes nothing is therefore false, although the Done when requirement of stable totals does hold. Compare evidence structurally or canonicalize it, and assert complete row equality for an unchanged replay rather than only block and commitment identity.
