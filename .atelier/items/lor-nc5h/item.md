---
schema: atelier.item
schema_version: 3
id: lor-nc5h
title: Export every follow-up card from Postgres as JSON Lines
status: in_review
mission: lor-a2s1
labels: []
priority: high
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aba40c67e-f65f-4afb-bff2-67dfe0986eb6%3Adelegate-task%3A00978fa4-0ce0-4fc8-807e-30ec97fc9400
ready: null
trivial: null
caused_by: null
created_at: 2026-12-26T07:05:40.258Z
---

## Goal

The cutover that moves follow-up cards to Atelier Server can take every card out of LoR in one file. `scripts/export-cards.sh` writes the whole `follow_up_card` table to stdout as JSON Lines, in the format decision 1 of `.atelier/missions/lor-a2s1/decisions.md` fixes. Another project is writing its import against that format and will compare the two stores row for row, so the format is not this item's to change.

## Ready for review

- [x] `scripts/export-cards.sh > cards.jsonl` prints one line per row of `follow_up_card`, ordered by `created_at` then `id`, and each line is byte for byte what `SELECT row_to_json(c) FROM follow_up_card c` gives for that row with the session time zone at UTC.
- [x] Every line parses as one JSON object with the table's 24 column names as its keys, in column order. A test compares the keys with the table's columns, so a column added later fails it.
- [x] A timestamp stored with microseconds comes out with all six digits, and comes out the same when the database's or the role's default time zone is not UTC.
- [x] A body with line breaks, quotes and non-ASCII text, a `null` in every optional column, and `links` with several entries each stay on one line and round-trip through a JSON parser.
- [x] It only reads: the statement runs in a read-only transaction, and the test shows the table unchanged after a run.
- [x] An empty table gives empty output and exit 0. A database that cannot be reached, or one without the table, gives a non-zero exit and no partial file content on stdout.
- [x] The database is `DATABASE_URL` when set and LoR's default otherwise. The test runs against the throwaway test database (`pnpm test:db:fast`), never the real one.
- [x] The script's header says what it is for, how to run it, and that its output holds private text and is never committed.

## Scope

- `scripts/export-cards.sh` and its test under `tests/db/`.
- Out: `src/server/cards.ts`, the routes, the CLI, any document other than the script's own header (lor-8spr is changing the card code at the same time), running it against the live database, and the import.

## Report

`scripts/export-cards.sh > cards.jsonl` now writes every follow-up card in
decision 1's format. It has not been run against the live database, which is
out of scope here.

It is one `psql` call holding decision 1's statement in a read-only
transaction, with the time zone set to UTC inside that transaction, so no
database, role or shell setting changes the output. `psql` prints nothing
until it holds the whole result, so a query that fails leaves stdout empty. A
full disk while writing also exits non-zero (tried by hand with `/dev/full`),
but can leave part of the file behind: trust a file only if the script exited 0.

`tests/db/exportCards.test.ts` has eight tests. Three things in it are worth
knowing:

- The 24 columns are written out and compared with both the table and the
  output, so adding a column fails the test until the import is told.
- The read-only check replaces `row_to_json` for this table with a function
  that reports the transaction's mode, for the length of that test.
- The default address is checked with a stand-in `psql`, so no test opens
  LoR's own database.

Taking out `READ ONLY`, the time zone, the `id` tie-break or `--quiet` each
made at least one test fail.

Checks, run one at a time:

- `pnpm typecheck`: passes, using the generated route tree of an existing
  build, because a new worktree has none.
- `pnpm test`: 515 passed.
- `scripts/test-db-fast.sh 2`: 383 passed, 1 failed. The failure is
  `tests/db/voice.test.ts`, "finds notes in any folder by remembered words":
  the seeded agent page ranks above the note it expects. It fails the same way
  on `main` without this change, and no item names it. It needs one.
