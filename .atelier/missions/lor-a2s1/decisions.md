# Decisions

Facts here were checked against the code at `7c8d4590` and the live database
on 26 December 2026.

## 1. How the export reads the table

`follow_up_card` has 24 columns (migration `drizzle/0023_silent_luke_cage.sql`;
no later migration touches it). The HTTP list cannot be the export: it caps
settled cards at 200 and reshapes each row.

Options:

- **`psql` printing `row_to_json` (chosen).** Postgres renders every value and
  nothing in between parses it, so a timestamp keeps its microseconds. The
  backup script already depends on the Postgres client tools.
- A Node script through `postgres.js` selecting columns. It would turn each
  `timestamptz` into a JavaScript `Date`, which holds milliseconds only.
- A Node script selecting `row_to_json(c)::text`. Equivalent output, more code.

Decision: `scripts/export-cards.sh` runs one statement in a read-only
transaction and writes its rows to stdout:

```sql
SELECT row_to_json(c) FROM follow_up_card c ORDER BY created_at, id
```

The contract another project imports against:

- One line per row, ending in a newline. An empty table gives empty output and
  exit 0.
- Each line is one JSON object with the 24 column names as keys, in column
  order: `id`, `origin_key`, `kind`, `subject`, `body`, `links`,
  `project_name`, `project_root`, `t3_environment_id`, `t3_project_id`,
  `t3_thread_id`, `thread_title`, `source`, `state`, `snoozed_until`,
  `reply_id`, `reply_text`, `replied_at`, `reply_delivered_at`,
  `reply_thread_id`, `created_by`, `created_at`, `updated_at`, `settled_at`.
- The session time zone is set to UTC, so a timestamp reads
  `2026-12-25T08:51:00.123456+00:00`. Postgres leaves out trailing zeros of
  the fraction, and the whole fraction when it is zero. An unset column is
  `null`.
- `links` is `jsonb`, printed as Postgres prints `jsonb`: keys in its own
  order, a space after each colon and comma.
- The client encoding is set to UTF-8.
- The database is `DATABASE_URL` when set, else LoR's default
  (`life_on_rails` on the local socket). The script does not read the env
  file, as `scripts/backup-postgres.sh` does not.

Run directly, not through `pnpm`, which prints its own lines to stdout.

## 2. Where the write setting lives

Options:

- **A variable in the env file, read at boot (chosen).** `AGENTS.md`: "Config
  is the env file only". Changing it means editing one line and restarting
  `lor-web`, which is how every other setting changes and takes a few seconds.
- A flag file read on each request. No restart, but a second kind of config.
- A row in Postgres. A table for a setting that lives a few weeks.

Decision: `LOR_CARDS_READ_ONLY`. `1` is on. `0` or unset is off. Any other
value fails at boot, as every invalid env value does, so a typo cannot leave
writes open in silence.

## 3. What a refused write looks like

The five write routes are `POST /cards`, `/cards/<id>/state`, `/snooze`,
`/reply` and `/delivered`. `lor card add`, `settle` and `reopen` use the first
two.

Decision: the server refuses, in one place, and the CLI prints what the server
said. The refusal is the existing `Refused` error: HTTP 409 with code
`cards-moved` and a message naming `atelier card`; `lor` exits 6. T3's sidebar
shows a 4xx message to the owner as a refusal and treats 5xx as "unreachable",
which it retries, so 409 is the status that stops a stale client.

- The token is checked first, so a caller without one still gets 401.
- The refusal comes before the body is validated and before the card is looked
  up. A write to an id that does not exist then answers 404 with the setting
  off and 409 with it on, which shows the setting's position without writing.
- A `POST /cards` whose `origin_key` already exists is refused too. It would
  change nothing, but a stale client must not believe it wrote.

A check in the CLI as well was rejected: the CLI would need the setting too,
and the server already answers for every client.

## 4. Order after the cutover

The dump comes first and the checks last, so they are two items (lor-7gr5,
lor-5h1r) and not one.

The card stack goes before the retired tables because both add a migration,
and migrations are numbered in sequence. One item at a time after the cutover.

`commitment.proposal_id` has a foreign key to `proposal`
(`commitment_proposal_id_proposal_id_fk`). Dropping `proposal` drops that
constraint and keeps the column, which is outside this mission. No commitment
holds a `proposal_id` today.

Rows on 26 December 2026: `follow_up_card` 3, `proposal` 120, and 0 in each of
`money_item`, `money_account`, `money_txn`, `tag` and `intent_tag`. Each drop
recounts.

The dump is useful for the dropped tables only: restoring all of it later
would lose whatever LoR recorded since.

A dump taken earlier is still exact for a table only if nothing wrote the
table since, and that is not a given. `LOR_CARDS_READ_ONLY` guards the card
routes alone, and it can be turned off again. `proposal` still changes while
LoR runs: deleting a time block cascades to its proposals, and Undo inserts
them again (`src/server/attribution/blocks.ts`). So each drop is deployed with
`lor-web` stopped: compare with the dump, drop, then start. A table that
differs gets a new verified dump, never a drop. Holding a table lock in one
transaction around a hand-run comparison and drop was rejected, because the
drop is a numbered migration run by `pnpm db:migrate`.

## 5. The restore check runs in a throwaway cluster

The local Postgres role can neither create nor drop a database (`rolcreatedb`
is false, as `scripts/install-postgres.sh` leaves it). lor-7gr5 restores into
a cluster of its own, made with `initdb` and `pg_ctl` the way
`scripts/test-db-fast.sh` makes one, and removes it afterwards.

## 6. The proposal enums go with the table

`proposal_kind` and `proposal_status` are used by `proposal` alone; every
other enum has a live column. Options:

- **Drop both with the table (chosen).** A type with no table is the kind of
  leftover this mission removes, and `pnpm db:generate` emits the `DROP TYPE`
  once their declarations leave the schema.
- Keep the two types declared so a single-table restore finds them.

Because they go, putting `proposal` back from the dump means restoring the two
types first: `pg_restore -t` restores a table and not its types. lor-7gr5
rehearses exactly that in its throwaway cluster: after the comparison it drops
the seven tables and the two types there, runs the restore commands it will
record, and compares again.
