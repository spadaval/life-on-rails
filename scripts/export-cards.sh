#!/usr/bin/env bash
# Every follow-up card in LoR as JSON Lines, for the move to Atelier Server: one row of
# follow_up_card per line, oldest first. The importer compares these lines with its own store,
# so the format is fixed: decision 1 in .atelier/missions/lor-a2s1/decisions.md.
#   scripts/export-cards.sh > cards.jsonl
# Run it directly: pnpm prints lines of its own to stdout. It reads DATABASE_URL, or LoR's
# database when that is unset, and only reads. A failure exits non-zero.
# The output holds private text (card bodies, replies, paths). Keep it out of the repository:
# it is never committed.
set -euo pipefail
export PGCLIENTENCODING=UTF8
psql "${DATABASE_URL:-postgres:///life_on_rails?host=/var/run/postgresql}" \
  --no-psqlrc --quiet --no-align --tuples-only --pset=pager=off --set=ON_ERROR_STOP=1 <<'SQL'
BEGIN READ ONLY;
SET LOCAL TIME ZONE 'UTC';
SELECT row_to_json(c) FROM follow_up_card c ORDER BY created_at, id;
COMMIT;
SQL
