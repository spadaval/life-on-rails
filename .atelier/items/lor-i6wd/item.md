---
schema: atelier.item
schema_version: 3
id: lor-i6wd
title: 'Phase 3a: Close T3/skill/nightly loop with project-level attribution, stale-fact audit, and <=60-char brief/wall sync'
status: in_review
mission: lor-5soc
labels:
- reset
- phase-3
priority: medium
blocked_by:
- lor-rn0a
- lor-syp7
- lor-tijy
implementers:
- thread:delegated-task:command%3Amcp%3A38dbc650-ac8b-4260-9185-c6d34a6b6b48%3Adelegate-task%3Abf9511a9-cf7a-4214-92c7-d4a6f908a5da
- mcp:launch:783e96e0438d0eab5d2f8dd6a76a619d0699c7dd5d338c2c4d969e81375e5623
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.811919211Z
---

## Goal

Close the human–agent loop across T3 threads, `skill/SKILL.md`, `src/db/pages/agent.md`, and the TRMNL X wall display (incorporating findings from parallel spike `lor-tijy`): non-assistant T3 threads write outcomes/milestones back to LoR, the nightly instructions attribute time at the project level and maintain each active project's canonical `last_change_summary` and `next_step_summary` plus a read-only stale-fact audit on `me`/projects, and the morning brief (`splitBrief` in `src/components/format.ts`) stays synced with the wall display (`src/server/trmnl/frame.ts`) at ≤60 characters with decisions auto-flagged to `Needs you` without duplicate WhatsApp sends.

## Done when

- [x] `skill/SKILL.md` instructs non-assistant T3 threads to write meaningful outcomes/milestones back to LoR via `lor intent set <id> --last-change "..." --next-step "..."`, `lor page`, and `lor done`.
- [x] `src/db/pages/agent.md` (and a migration/CLI note to sync the live `agent` page) updates the nightly instructions (informed by `lor-tijy`) to: attribute time at the project level via `lor recategorize`, update each active project's `last_change_summary` and `next_step_summary`, and audit stale facts in `me` and project pages by reporting them quietly in the morning brief / `Needs you` (respecting the no-edit rule on `me`).
- [x] An end-to-end DB/API test proves that given a project with an existing active task, recording a milestone (`--last-change`) and a new proposed step (`--next-step`) through the `lor` write path causes the `/goals` Project Card read to return that exact milestone and next step rather than an older task or routine wiki edit.
- [x] `src/components/format.ts` (`splitBrief`) and `src/server/trmnl/frame.ts` enforce and sync a ≤60-char one-thing line between the morning brief and the TRMNL X wall display, and brief decisions flagged to `Needs you` do not trigger duplicate WhatsApp `lor:flag` sends.
- [x] `pnpm typecheck`, `pnpm test` (`tests/trmnl`, `tests/shared/brief.test.ts`, `tests/lor-cli.test.ts`), and `pnpm test:db` pass.

## Scope

In: `skill/SKILL.md`, `src/db/pages/agent.md`, `src/components/format.ts`, `src/server/{trmnl/,channel/,api/,graph.ts}`, `cli/lor.mjs`, `tests/`.
Out: Running the live 5-day `lor-tijy` trial itself (prerequisite blocker) or live LLM nightly prompt grading (noted under mission "Not proven at code-merge time").

## Report

A thread's milestone now reaches the project's card, the nightly labels time by project and keeps the cards current, and the brief's one next action is the same 60 characters on Today, the phone and the wall.

### What changed

- **Threads write back (`skill/SKILL.md`).** A new section, "Write back what happened", tells any thread that moves one of Sumeet's projects to record the outcome before it ends: `lor intent set <project_id> --last-change "..." --next-step "..."`, a decision or fact on the project's page with `lor page update`, and `lor done <task_id> --memo` for a task it finished. It says what counts as a milestone and what does not, and that a thread with no matching project appends to `inbox` instead of making one. "When to load what" and "Where things go" point to it.
- **Nightly instructions (`src/db/pages/agent.md`).**
  - Step 7 labels time at the level of the project with `lor recategorize`, the goal only when the project is unclear, and Work, Sleep, Leisure or Admin for time that served no goal. Per Sumeet's ruling that dropped the `lor-uxcl` gate, a label that is probably right is written; he fixes it on the dashboard.
  - From `lor-tijy`: evidence is ranked with Sumeet's own T3 messages first; a gap over 15 minutes between them ends a span; commits say what a project got and never when he worked (agents commit while he sleeps); a place supports only Work at the office and Sleep at home; the work laptop is invisible so weekday office hours are Work; a stretch with no evidence stays grey.
  - Step 8 updates each active project's last change and next step with `lor intent set`, and leaves a still-correct next step alone.
  - Step 9 is the stale-fact audit: it reads `me` and the pages of projects touched yesterday, changes nothing, and logs up to three findings as `lor log "Stale? ..."`. The brief gives them one quiet line, and one that needs his answer is flagged with `--quiet`.
  - The live `agent` page had two edits the file lacked (the `topics/projects-overview` step and the short-brief, Monday-tour sentences). I folded both into the file so a sync does not lose them.
- **Syncing the live `agent` page.** The seed never overwrites it. `AGENTS.md` ("Talking to the running service") now has the commands: diff the live page against the file, then `lor page update agent --base <version> --file src/db/pages/agent.md` from a thread Sumeet is in. I did not write to the live page: this change is not deployed, and the new instructions name `--quiet`, which the running service does not have yet. **The lead or Sumeet needs to run that sync after deploy.**
- **One 60-character line (`src/components/format.ts`, `src/server/trmnl/frame.ts`).** The wall had its own `splitBrief` with a different rule from Today's, so the two could show different sentences. There is now one `splitBrief`, in `format.ts`, and `pickOne` uses it. Its lead is never over 60 characters (`BRIEF_LEAD_MAX`): a longer sentence is cut at a word and the full text stays in `rest`.
- **Write rule (`src/server/memory/pages.ts`).** When the agent writes a `briefs/YYYY-MM-DD` page whose first sentence is over 60 characters, the write is refused with `brief-lead-too-long` (exit 6) and a message that says to shorten it. The cut in `splitBrief` is only for briefs written before this rule and for the owner's own edits, which the rule does not apply to.
- **No duplicate ping (`src/server/intents.ts`, `src/server/api/v1.ts`, `cli/lor.mjs`).** The duplicate came from the brief being one WhatsApp message while each flag it raised was sent again by the `channel_flags` job as `Needs you: ...` from `lor:flag`. `lor task flag <id> "..." --quiet` and `lor intent create ... --flag "..." --quiet` put the task under Needs you with `notified_at` already set, so `sendFlags` never sends it. A later plain flag on the same task still goes out once. The brief instructions use `--quiet` for decisions.
- **Spec.** `docs/v2-product-engineering-spec.md` updated at the wall's one thing, Needs you, and the brief and nightly rows.

### Behaviour changes to know about

- Today's brief line no longer ends at a full stop inside the first 15 characters ("Dr. Lee at 3..." used to be cut at "Dr."). This is the wall's old rule, now shared.
- The demo set's two briefs opened with sentences of 63 and 88 characters and were refused by the new rule, so I shortened them (`seeds/demo/pages/brief-*.md`) and regenerated `android/homecore/.../lab/DemoDay.kt` with `scripts/lab/demo-fixture.mjs`. The regenerated file also changes three `"google": true` to `false`: the fixture was stale since `lor-00gq` removed Google Tasks. No Kotlin test reads those values; no Android build was run.
- `scripts/ui-check.mjs` wrote a 79-character one-sentence brief through `lor` for its phone-width check; it now writes a 57-character one, which is still cut off at 412px.

### Tests

- `tests/db/agentLoop.test.ts` (new): runs the real `cli/lor.mjs`, hands the request it makes to the API, and reads the card the way `/goals` does. On a project with a done task and an open task, `lor intent set --last-change --next-step` makes the card return exactly that milestone and step; a later `lor page update`, a new task and `lor done` on another task do not displace it; `--next-step off` hands the next step back to the open task. Also the brief write rule on create, update and dry run, and its two exemptions.
- `tests/db/channel.test.ts`: quiet flags through the API show under Needs you, `sendFlags` sends 0, and the only outbound message is the brief's.
- `tests/shared/brief.test.ts`, `tests/trmnl/frame.test.ts`: the 60-character limit, and that the wall's text equals Today's lead for the same brief and draws at the largest size.
- `tests/lor-cli.test.ts`: `--quiet` is a switch on both commands.

Results: `pnpm typecheck` passes; `pnpm test` 30 files, 278 tests pass; `pnpm test:db` 21 files, 179 tests pass. `verify.mjs screen today` passes with no browser errors (shots in `/tmp/lor-verify/lor-i6wd/today`). On the test server, the real CLI got exit 6 for an 80-character brief, and a `--quiet` flagged task had `flagged_at` and `notified_at` both set.

`pnpm typecheck` needed `src/routeTree.gen.ts` copied from the main checkout first; that is the known gap in `lor-iurl`, not something this change touches.

### Not proven

- How well a live nightly follows the new instructions (out of scope, per the mission).
- The wall was checked by `tests/trmnl` and not by rendering a frame to a file: the HTML it draws for a brief is unchanged apart from which sentence it is given.

### Responses

- 1-9k71.1: fixed in f0ac2b251a6e6d577a7b4f2329bac280b228d603
- 1-9k71.2: fixed in f0ac2b251a6e6d577a7b4f2329bac280b228d603
- 1-9k71.3: fixed in f0ac2b251a6e6d577a7b4f2329bac280b228d603
- 2-wcr4.2: fixed in 715290f9f51e8e42f1d5d5f4eb443cac54550237
- 2-wcr4.4: fixed in 715290f9f51e8e42f1d5d5f4eb443cac54550237
