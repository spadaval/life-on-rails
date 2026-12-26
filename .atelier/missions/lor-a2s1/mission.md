---
schema: atelier.mission
schema_version: 3
id: lor-a2s1
title: Follow-up cards leave LoR, and six retired tables go with them
status: open
labels: []
lead: null
planners:
- thread:delegated-task:command%3Amcp%3Af754bb37-cda0-455a-90d2-6e350af23493%3Adelegate-task%3A8b2ebf21-02b8-4471-b7c0-46044869a0f8
ready: null
created_at: 2026-12-26T07:02:53.006Z
---

## Why

On 26 December 2026 the owner settled a cleanup of his workshop. T3 Code's
sidebar keeps its follow-up cards in Atelier Server from now on, where the
rest of T3's workspace data lives, and agents write them with `atelier card`.
LoR keeps calendar, mail, tasks, time and the assistant, and gives up the
card stack it gained on 25 December (lor-yx1i). The same direction removes
six tables that have had no reader since the December reset.

Another project builds the replacement and runs the cutover. This mission is
LoR's side of it: what the cutover needs from LoR first, and what LoR deletes
once the replacement is proven.

## Outcome

Before the cutover, LoR can hand over every card and can stop taking card
writes:

- One command writes the whole `follow_up_card` table as JSON Lines, in the
  format [decisions.md](decisions.md) fixes, without changing anything.
- One setting makes every card write refuse and name `atelier card`, while
  reads keep working. It ships off, and turning it on or off again needs no
  code change.

After the cutover is proven, LoR has no card code, no card table and no
`money_item`, `money_account`, `money_txn`, `tag`, `intent_tag` or `proposal`
table, and everything else works as it did.

## Success criteria

Before the cutover (the first lead's run ends here):

- On the live database the export prints as many lines as
  `select count(*) from follow_up_card` returns, and each line is the text
  `row_to_json` gives for that row. Check: the helper's database test, and
  one run against the live database into a scratch file that is then deleted.
- With the setting on, each of the five card write routes answers 409
  `cards-moved` and leaves the table as it was, and both card read routes
  answer as before. With it off, `tests/db/cards.test.ts` passes unchanged.
  Check: `pnpm test:db:fast`.
- The live service runs the merged code with the setting off, and a card can
  still be added, read, settled and reopened through `lor card`.

After the cutover:

- A dump of `life_on_rails` taken outside the nightly rotation restores into
  a scratch database, and the seven tables to be dropped hold the same rows
  there as in the live database. Check: lor-7gr5's report.
- `grep -ri "follow_up_card\|cardsToken\|LOR_CARDS" src cli scripts skill tests .claude/skills/verify-lor AGENTS.md`
  finds nothing, `lor card` is an unknown command, and `\dt` in the live
  database lists none of the seven tables.
- `pnpm typecheck`, `pnpm test` and `pnpm test:db:fast` pass on `main`.
- On the live service after the last drop: one run each of
  `assistant-nightly`, `assistant-brief`, `assistant-mail` and
  `assistant-work` ends without error, `/device/` answers the phone's reads,
  Review and Today load, undoing a time-block change restores the block, and
  the wall display draws a frame. Check: lor-5h1r's report.

Not proven when this mission closes: that Atelier Server's cards work. That
is the other project's to prove, and lor-ies9 records that it did.

## Scope

Before the cutover, in parallel:

1. lor-nc5h: the export helper.
2. lor-8spr: the write setting.

After the cutover, one at a time, in this order:

3. lor-ies9: the program's lead records that Atelier Server's cards are
   proven live. Every later item waits on it. No agent of this mission
   starts or closes it.
4. lor-7gr5: the dump, its restore into a scratch database, and the
   comparison. Nothing is dropped before it is done.
5. lor-scul: remove the card stack, the setting from item 2 included.
6. lor-zo1h: drop the six retired tables and the `proposal` undo holdover.
7. lor-5h1r: check the live service after the removals.

Out of scope, and not to be changed by any item:

- The standing assistant: `runner/`, `src/server/work.ts`, `assistant_work`,
  `src/server/channel/`, `/device/assistant` and the assistant timers.
- Live features: `checkin`, `time_inference`, the `intent` project summaries,
  `/device/` as the phone and the voice app use it, Review, Today and the
  wall display.
- `score_snapshot` and the retired columns (`intent.google_task_id`,
  `intent.completion_weight`, `intent.goal_mix`, `commitment.proposal_id`).
  They stay; only the six tables named above go.
- Atelier Server, the T3 frontend, the import of the exported file, and the
  cutover itself.
- Starting lor-z20l. lor-scul rewrites its record to use `atelier card` and
  leaves it open.

## Authority

Dropping a table cannot be undone by a revert. This mission drops seven:
`follow_up_card` in lor-scul and the six retired tables in lor-zo1h. The
owner's direction of 26 December 2026 allows both drops once two things
hold, and asks for nothing further:

- lor-ies9 is closed by the program's lead, which says Atelier Server's
  cards are proven live.
- lor-7gr5 is done: the dump outside the nightly rotation is verified to
  restore, and the rows of the tables to be dropped are recounted against it
  immediately before each drop.

Everything else here is undone by a revert or by changing the setting back.
The export file and the dump hold private text. They stay on the machine
that runs LoR, are never committed, and the export file from a check run is
deleted.

The first lead's run lands lor-nc5h and lor-8spr and deploys them with the
setting off. It does not turn the setting on in the live service, alter any
table, or start items 3 to 7.

## Result
