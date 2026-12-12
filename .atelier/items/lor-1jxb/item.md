---
schema: atelier.item
schema_version: 3
id: lor-1jxb
title: Explain reconstructed sessions in Time and let the owner correct and undo a label
status: changes_requested
mission: lor-c0o2
labels: []
priority: medium
blocked_by:
- lor-qo0o
implementers:
- thread:delegated-task:command%3Amcp%3A22fb1800-f406-46b5-a401-a0bb9b2111ab%3Adelegate-task%3A51d77607-6261-4d67-83bd-38a8299b5466
ready: null
trivial: null
caused_by: null
created_at: 2026-12-12T18:47:38.501075208Z
---

## Goal

Make a reconstructed stretch understandable and reversible without a review inbox.

## Done when

- [x] Group related fragments for reading without bridging idle minutes. Show the contributing spans, evidence, reason and whether each counts.
- [x] The owner can correct a label or exclude an inference and undo it. Rerunning inference respects the correction. A stale undo cannot overwrite intervening work.

## Scope

Time on web, mobile deep links, correction and undo. Use the exclusion record from lor-qo0o. Include stale edit handling and preserve existing block editing.

## Report

The owner can now read a reconstructed stretch in Time as one session, see why each piece counts, and relabel it or stop it counting with Undo. Later nightly runs keep the correction, and an Undo that would overwrite later work is refused whole.

**What changed**
- Grouping (`src/server/attribution/sessions.ts`, pure): inferred pieces of one label at most 15 minutes apart, with no counted time for another label between them, form a session. It counts only its pieces' seconds (`counted_s`) and reports the uncovered minutes between them (`between_s`); nothing is bridged. Exclusions that overlap or touch it are attached. `getToday` returns `sessions`: each piece with its bounds, whether it counts, whether it is still the nightly's (`owned`), source, reason and only the evidence that bears on it, made readable (T3 message, "Termux on the phone" linking to the day's record, the calendar event's title). `lor day` lists the sessions under Reconstruction.
- Corrections (`blocks.ts`): `recategorizeBlocks` and `uncommitBlocks` change several blocks in one transaction and return a snapshot per block. `recategorizeBlock` and `uncommitBlock` now return their snapshot too. `undoBlockChanges` restores a list all or none, with the existing per-block checks: the block must be exactly as the change left it, and no timer, manual or committed block may now cover the restored span. A relabelled piece is protected from reconstruction (its label no longer matches `time_inference`); "Don't count it" records an exclusion per piece, which Undo removes.
- Server functions: `recategorizeFn` and `uncommitFn` take `blockId` or `blockIds` and return `undo` (not when `remember` made a rule, since Undo would not take the rule back). `undoBlockFn` takes one snapshot or a list. New `releaseExclusionFn`. `getTodayFn` takes `block`: an id with no date opens that block's day.
- Time page (`src/routes/index.tsx`): a session is one row in Sessions. Opening it shows the summary, "Don't count it", a relabel picker and the pieces with evidence; "Edit this piece" opens the existing block editor for one piece. Relabel in the existing editor now offers Undo too. A "Left unknown" panel lists the day's exclusions with Reconsider (release; queues the day). A `block=<id>` link without a date pins the resolved date in the URL, so the page stays on that day after the block itself is gone. The phone's existing `/?view=time&block=<id>` rows open sessions this way; no Android change was needed.
- Docs: spec (Time) and the verify-lor Today reference.

**Evidence**
- `pnpm typecheck` passes (generated routes copied from main). `pnpm test`: 286 passed, including `tests/attribution/sessions.test.ts` (grouping rules, evidence filter). `pnpm test:db`: 204 passed, including 6 new tests in `tests/db/sessions.test.ts`: grouping around a protected timer with per-piece evidence; relabel, rerun keeps it, Undo makes it the nightly's again (a later run withdraws it); not counting, rerun writes nothing, Undo restores exactly; a stale relabel undo refused whole after a trim; an exclusion undo refused once a timer covers it, or once the exclusion was released and the stretch rewritten; single-block undo for relabel and uncommit.
- Verify server (:3857, test DB, demo data, built from this tree): `/tmp/lor-verify/life-on-rails-lor-1jxb/e2e/` holds `setup.sh` (a reconstructed yesterday via the real `cli/lor.mjs`, cut by a Reading timer and an uncounted calendar guess, with a Termux phone record as evidence), `drive.mjs` and `drive.log` (every check `ok`), `run-*.json` (each rerun: kept/added) and screenshots: `1-session.png` (session summary "25m counted in 2 pieces · 10m between them is not counted", pieces with evidence), `1b-session-412.png` (phone width), `2-relabelled.png`, `3-undone.png`, `4-not-counted.png` (still on the session's day; Left unknown lists both pieces), `5-restored.png`, `6-stale-undo.png` ("Can't undo: that block was changed since.", nothing changed), `7-edit-piece.png`. The existing Today flow (`verify.mjs screen today`) passes: `/tmp/lor-verify/life-on-rails-lor-1jxb/today/`.
- Found and fixed while verifying: "Don't count it" on a page opened by block link jumped to today, because the block the link named was gone on reload. The date is now kept in the URL.

**Limits**: Undo lasts until the next action or navigation, as for stop and delete; after that, Reconsider releases an exclusion (the next run redoes the day) and a relabel is reversed by relabelling. The phone has no session view of its own; it opens the web Time page. Session grouping is for reading only; nothing is stored.

**Round 2 (answers review 1-6hn4)**: every snapshot now carries `exclusions_seen`, the exclusions over the time Undo would restore, taken in the change's own transaction. Undo refuses the whole action, changing nothing, unless that set is still the same. A later exclusion over the time and a released (reconsidered) one both refuse; exclusions that were there before the action are in the set and stay. A snapshot without the field, from a page loaded before this change, is refused with "reload it". Two new DB tests cover the reviewer's two sequences, the first on a two-piece session where only one piece is stale, so neither comes back. The other piece alone can still be undone. The reviewer's `review-stale/reproduce.mts` now reports both undos refused with 0 counted seconds (`results.json`; the earlier output is kept as `results-before-fix.json`). `pnpm test` 286, `pnpm test:db` 206 and typecheck pass. The Time drive (13 checks) and the Today flow pass on a rebuilt test server.

### Responses

- 1-6hn4.1: fixed in fd5e8b625174b95e3bdcf85872ac0406e5b09c7e
