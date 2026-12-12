---
schema: atelier.item
schema_version: 3
id: lor-qo0o
title: Reconstruct supported intervals across gaps and mixed activity without touching protected time
status: in_review
mission: lor-c0o2
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3A0cba84b1-81b5-40c6-a6c0-1be99c880ba7%3Adelegate-task%3A4e8b2e5d-08da-4769-9060-84aa5b1ec912
ready: null
trivial: null
caused_by: null
created_at: 2026-12-12T18:47:33.038742745Z
---

## Goal

A night with phone use, a mixed place block and a gap evidenced only by the owner’s T3 messages can produce an honest account of project time. The same night can run again after delayed uploads without duplicate minutes or lost corrections.

## Done when

- [x] A test-database run through the agent interface reconstructs a supported subinterval of a mixed block and a supported missing interval. The day read shows source, reason and precise bounds. Unknown stretches stay uncounted.
- [x] The nightly workflow processes delayed evidence over the seven completed local days immediately before today (include day seven, exclude day eight from routine scans), gives human messages a 15-minute maximum gap, excludes autonomous work as proof and gives up on insufficient evidence. An unchanged repeat run leaves totals stable. Changed evidence revises or withdraws only untouched inference-owned commitments. Test partial reassignment, withdrawal and the same replay after owner correction.
- [x] New or changed evidence queues affected local dates regardless of age. Test an upload for day eight, including an extension to an existing observation. Bounded jobs eventually process older pending days without manual replay or lost work across failure.
- [x] Database tests prove no overlapping actual seconds, no writes over owner edits, exclusions, commitments outside reconstruction, ongoing or paused timers, and safe handling of stale input, midnight, DST, late fill and conflicting evidence. Existing time and undo tests pass.

## Scope

Own the durable exclusion record and enforce it across sync and repeat inference. Document inferred interval precedence, who can revise it and the commitment path in AGENTS.md and the product spec. Time writes, fill, evidence provenance, CLI, API, nightly instructions and docs. Keep attribution in the existing agent role. Do not import raw conversations, run a new collector or modify live records. Document how to activate the updated nightly instructions alongside the release.

## Report

The nightly agent can now count supported project time that has no block under it, or that sits inside a mixed place block. It does this with one call, `lor reconstruct <date> --base <revision>`. Reruns are stable, and owner corrections and exclusions hold on every later run.

**What changed**
- `src/server/attribution/reconstruct.ts` (new): `reconstructDay` takes every slice the agent has evidence for on one completed local day. Under `lockBlocks` it writes them as `origin='inferred'` blocks, committed as recategorize commits (`via=agent`), and changes only what differs. It also re-syncs fill and clears the day's queue entry. Each slice counts only where its own evidence covers it. An observation's interval counts. So does the stretch between point evidence (the owner's T3 messages, a fix, a sent text) at most 15 minutes apart. A lone point counts for nothing. The server refuses `source=agent` and timer-marker observations, and anything someone else wrote, as evidence. Commits are not an evidence kind. A cited phone, place or calendar block is stored as the observations or event behind it. The agent may cite a block, an observation, a calendar event or a T3 message.
- Protected time is never written. That covers timer and manual blocks (an open or paused one from its start on), every commitment reconstruction did not make, every inferred block the owner changed, and exclusions. Only untouched own blocks are revised or withdrawn: the bounds, label and commitment must still match `time_inference`. Gaps, conflicting labels and protected overlaps are reported back as `unsupported`, `conflicts` and `protected`, and left unknown.
- Stale writes: `lor day` prints `Revision`, a hash of the day's protected blocks, its exclusions and its queue generation. A write with an old revision is refused (`stale`, exit 6).
- Exclusions (`time_exclusion`) are intervals, so they survive fill re-syncs. Three owner actions record one: "Don't count it" on an inferred block (the block goes), trimming an inferred block (the cut-off time), and deleting one (Undo removes the exclusion and restores the block and its provenance). `lor time exclude` and `lor time release` exist for when the owner asks; release queues the affected days.
- Queue (`reconstruct_queue`): a phone upload that inserts or extends an observation queues every completed local day it touches, at any age, in the upload's transaction. `recordObservation` now reports `changed`. `lor reconstruct pending` lists the seven completed days before today plus up to seven older queued days, oldest first. A day leaves the queue only on a successful reconstruction whose read saw the latest generation.
- Day read: inferred blocks show source, reason and second-precise bounds, and say when the owner has changed them. A `## Reconstruction` section shows the revision, queued evidence and the "Left unknown" exclusions. The Time panel says "inferred from <source>: <reason>".
- Fixed in passing: `editBlock` refused only overlaps with timer and manual blocks. It now also refuses committed and inferred blocks, which closes a way to overlap actual seconds. `takenSpans` lists `inferred`.
- Migration `drizzle/0017_wandering_anthem.sql` is additive: an enum value and three tables.
- Docs: AGENTS.md (precedence and the reconstruction rule), spec ("Reconstruction", state-machine rows, data model, CLI, who may write what, nightly row, activation), `skill/SKILL.md`, and `src/db/pages/agent.md` step 7, which is rewritten around `lor reconstruct`.

**Evidence**
- `pnpm typecheck` passes (generated routes copied from the main checkout). `pnpm test`: 282 passed. `pnpm test:db`: 191 passed in round 1, including the 8 new tests in `tests/db/reconstruct.test.ts`. Existing time and undo tests are unchanged and pass.
- The DB tests cover the CLI and API round trip (subinterval of a place block, empty interval, timer untouched, 30-minute gap unsupported) and repeat-run identity. They also cover partial reassignment, withdrawal, and replay after relabel, uncommit, trim and delete with undo. The rest: stale refusal; open and paused timers; midnight refusal; the 25-hour DST day (2026-11-01); conflicts; evidence validation; block and calendar citation with stable reruns; late fill yielding; no overlapping seconds; the day-8 upload and its extension; generation races; bounded older-day draining with a failed run keeping its day; exclude and release. Pure tests cover `supportOf` and `planReconstruction`.
- Verify server (:3857, test DB, demo data): `/tmp/lor-verify/life-on-rails-lor-qo0o/e2e/` holds `e2e.sh`, the day reads before and after, the run outputs and `today.png`. The flow ran through the real `cli/lor.mjs`: a late upload for a day nine days back queued it outside the routine window. The first run added 25 minutes, and the timer kept its 10. A rerun kept all three blocks. The owner then excluded 09:10–09:20. New phone evidence made the old revision stale. The reread run withdrew nothing it should not have and kept 15 minutes. No blocks overlapped.

**Activation (with the release, not done here)**: deploy, so `pnpm db:migrate` applies 0017. Then merge `src/db/pages/agent.md` into the live `agent` page as AGENTS.md describes: diff, fold live edits into the file, then `lor page update agent --base <version> --file src/db/pages/agent.md --note lor-qo0o` from a thread Sumeet is in. Until then the nightly keeps using `lor recategorize`, which still works.

**Round 2 (answers review 1-dnzi)**: every finding is fixed, the deferred sixth included.
- The queue entry carries a new random token on every change, and the token is part of the day's revision. A stale run can no longer clear a day that was queued again. Migration 0017 was regenerated with the token column and is unreleased.
- `recordObservation` queues the days of any new or extended observation that counts as evidence, in the same statement, so WhatsApp imports, sent mail and channel messages queue as phone uploads do. The calendar poll queues the old and new days of an event that changes or moves, and the days of one that is cancelled.
- The dashboard's snapshot schema now carries `exclusions` and `inference`.
- An archived intent keeps the inferred time a replay resends, and new time for it is reported as `archived`.
- Splitting copies the inference row to the right half.
- Evidence is compared in canonical form, so an unchanged replay rewrites no row.
- Seven new database tests cover these, including the dashboard Undo round trip. The reviewer's reproduction scripts now show the stale run refused, the imported day queued and provenance restored. `pnpm test` 282, `pnpm test:db` 197 and typecheck pass.

**Round 3 (answers review 2-t5pe)**: an archived intent's slices are now cut to the seconds its untouched inferred blocks already cover, so regrouping or extending them keeps that time and refuses only the new seconds. A new test covers regrouping, extension and partial withdrawal alongside another project's revision on the same day. `pnpm test` 282, `pnpm test:db` 198 and typecheck pass.

**Limits**: the server trusts the timestamps on T3 message evidence, because LoR cannot see T3. It also cannot tell a delegated thread from a human one; the instructions carry that rule. The seven-day routine scan is what catches T3 messages that arrive late. A first import of a long WhatsApp history queues every day that has a message the owner sent, and the nightly works through them seven a night. Exclusions bar reconstruction only. Fill still shows its uncounted guesses there, and auto-apply rules are unaffected. Day pages and history UI are left to lor-1jxb and lor-4gam.

### Responses

- 1-dnzi.1: fixed in cfa61ec93a8d64ed62698257fa8ff2942b2063b7
- 1-dnzi.2: fixed in cfa61ec93a8d64ed62698257fa8ff2942b2063b7
- 1-dnzi.3: fixed in cfa61ec93a8d64ed62698257fa8ff2942b2063b7
- 1-dnzi.4: fixed in cfa61ec93a8d64ed62698257fa8ff2942b2063b7
- 1-dnzi.5: fixed in cfa61ec93a8d64ed62698257fa8ff2942b2063b7
- 2-t5pe.4: fixed in 57cd292f0b4738543c87918c80734a1590f165d4
