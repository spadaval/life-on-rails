---
schema: atelier.item
schema_version: 3
id: lor-7gr5
title: A dump outside the nightly rotation restores, and the tables to drop match it
status: open
mission: lor-a2s1
labels: []
priority: medium
blocked_by:
- lor-ies9
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-26T07:05:45.929Z
---

## Goal

Dropping a table is the one step in lor-a2s1 that a revert cannot undo, and the owner's direction allows it only behind a backup that is known to restore. This item takes that backup and proves it, before anything is dropped.

The seven tables to be dropped are `follow_up_card`, `money_item`, `money_account`, `money_txn`, `tag`, `intent_tag` and `proposal`. The enum types `proposal_kind` and `proposal_status` go with `proposal` (decision 6 of `.atelier/missions/lor-a2s1/decisions.md`).

## Ready for review

- [ ] A full `pg_dump` of `life_on_rails` exists in a directory that `scripts/backup-postgres.sh` never prunes, readable by its owner only. The report names the file, its size and its checksum.
- [ ] The dump restores with no errors into a throwaway Postgres cluster made for this check (decision 5), and the restored database has the same tables as the live one.
- [ ] For each of the seven tables, the restored copy holds the same rows as the live table: the same count and the same hash of its rows in key order. The report gives both figures per table and the exact command that computes them, so the lead can run the same command before each drop.
- [ ] In the throwaway cluster, the seven tables and the two enum types are then dropped, each table is put back from the dump by a command the report records, and the count and hash match again. `proposal` comes back with its types and its 120 or so rows.
- [ ] The throwaway cluster is stopped and removed. The dump stays until the owner removes it.
- [ ] Nothing in the live database was changed, and `lor-web` was not stopped.

## Scope

- Commands against the live database that only read, a throwaway cluster, and this item's report.
- Out: any code change, any change to `scripts/backup-postgres.sh` or its timer, and any drop in `life_on_rails`.
- The lead writes the detailed steps when lor-ies9 is closed. Row counts on 26 December 2026 are in decision 4.
