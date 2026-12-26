---
schema: atelier.item
schema_version: 3
id: lor-nc5h
title: Export every follow-up card from Postgres as JSON Lines
status: building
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

- [ ] `scripts/export-cards.sh > cards.jsonl` prints one line per row of `follow_up_card`, ordered by `created_at` then `id`, and each line is byte for byte what `SELECT row_to_json(c) FROM follow_up_card c` gives for that row with the session time zone at UTC.
- [ ] Every line parses as one JSON object with the table's 24 column names as its keys, in column order. A test compares the keys with the table's columns, so a column added later fails it.
- [ ] A timestamp stored with microseconds comes out with all six digits, and comes out the same when the database's or the role's default time zone is not UTC.
- [ ] A body with line breaks, quotes and non-ASCII text, a `null` in every optional column, and `links` with several entries each stay on one line and round-trip through a JSON parser.
- [ ] It only reads: the statement runs in a read-only transaction, and the test shows the table unchanged after a run.
- [ ] An empty table gives empty output and exit 0. A database that cannot be reached, or one without the table, gives a non-zero exit and no partial file content on stdout.
- [ ] The database is `DATABASE_URL` when set and LoR's default otherwise. The test runs against the throwaway test database (`pnpm test:db:fast`), never the real one.
- [ ] The script's header says what it is for, how to run it, and that its output holds private text and is never committed.

## Scope

- `scripts/export-cards.sh` and its test under `tests/db/`.
- Out: `src/server/cards.ts`, the routes, the CLI, any document other than the script's own header (lor-8spr is changing the card code at the same time), running it against the live database, and the import.
