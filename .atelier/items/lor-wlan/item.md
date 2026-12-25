---
schema: atelier.item
schema_version: 3
id: lor-wlan
title: One weekly run reviews every project, instead of three sweeps that each see one
status: approved
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- ee14cbbd-8631-4c19-9315-bbfc61598fbf
ready: null
trivial: null
caused_by: null
created_at: 2026-12-25T08:31:15.282Z
---

## Goal

Once a week an assistant run looks across all of Sumeet's projects, clears stale tracker items, starts the few jobs most worth doing, and brings them at most five things to look at. About 490 items are open across six project trackers and nothing goes through them. Three separate per-repository sweeps were scheduled on 25 December, but they cannot compare projects, so each would fix small things even in a week when none of them matter.

Sumeet settled this in T3 thread 132a4f1a-a489-4887-a311-ce4eb0a30cc1 on 25 December. Asked whether small fixes may run without asking: "Yeah, that sounds good. Clearing out small tasks is useful, but we ideally want more." On the design, including up to three substantial things a week: "Yeah, do it."

## Ready for review

- [x] `runner/weekly.sh` starts a T3 thread titled `Weekly <date>` on the assistant's provider and model, and `assistant-weekly.timer` runs it on Saturdays at 04:00, separately from the nightly. A failure sends Sumeet the reason, as for the brief and nightly.
- [x] The agent page describes the run: last week's answers, the projects overview, closing stale tracker items with proof, choosing at most ten jobs across projects, at most three substantial, and one short report with at most five things for Sumeet and a link to everything left out.
- [x] The run hands work to the existing queue and fixes nothing itself. The same tracker item cannot be queued twice in different weeks, and work Sumeet dismissed or put off under any source is left alone.
- [x] `ready` without asking is allowed only for small, easily reverted fixes to defects already filed, and for up to three substantial jobs a week whose new features stay on a branch. External messages, spending, irreversible acts and new commitments still need Sumeet.
- [x] The nightly leaves the weekly report open, and any `Work: For Sumeet: …` thread, until they answer.

## Scope

- `runner/weekly.sh`, its two units, `scripts/install-units.sh`, `src/db/pages/agent.md`, the runner tests, and the lines in the spec, README and AGENTS.md that name the runs.
- After the merge: link and start the timer, and make the same edit in the live page, `Wiki/agent.md` in the vault. The live page's step 7 differs from the seed on purpose, so the edit is applied by text and the file is not copied.
- Out: sidebar cards (another thread is building them; the run reports in its own thread until they work), and a command that lets an agent close a stale proposal in the queue.

## Report

The weekly review is a fourth T3 run beside the brief, nightly and queued work. Its procedure is on the agent page, like theirs, so Sumeet can change it without a release.

It runs on Saturday because the three old sweeps first run on Sunday 27 December. The first weekly run is on the 26th, so the two never work on the same day, and the sweeps are deleted once it has worked.

It captures under the fixed source `weekly` instead of its thread id. The queue identifies an entry by source and key, so a new thread id each week would queue the same item again, even after Sumeet had dismissed it.

Checks: `vitest run tests/runner.test.ts` 33 passed; `tsc --noEmit` clean; `systemd-analyze` puts the next run at Saturday 26 December 04:00 EST, and its only complaint is that the script is not on `main` yet. Not tested: a real run. The first one is on Saturday, and this thread checks it afterwards.

### Responses

- 1-vb0t.1: fixed in 5f80b1f0d72d3b81ef34d6cf8292b5dd089ab5ba
- 1-vb0t.2: fixed in 5f80b1f0d72d3b81ef34d6cf8292b5dd089ab5ba
- 1-vb0t.3: fixed in 5f80b1f0d72d3b81ef34d6cf8292b5dd089ab5ba
- 1-vb0t.4: fixed in 5f80b1f0d72d3b81ef34d6cf8292b5dd089ab5ba
- 2-24yt.5: fixed in dcc8f2ff8710463344897f9d12ed1680b6ca236c
