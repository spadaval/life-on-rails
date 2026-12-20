# Recover page history from a local Git archive

`pnpm --silent pages:archive` rehearses moving LoR pages without losing versions,
links or subjects. It exports every `page` and `page_version` row, compares
an archive with a database, restores the original snapshot, and returns a
later committed body edit to a matching test copy. LoR still reads and
writes PostgreSQL. These commands neither switch a writer nor activate
instructions from a page.

The archive is a new private bare Git repository. Each current body is
ordinary Markdown at `pages/<slug>.md`. `manifest.json` holds original IDs,
subjects, digest flags, titles, timestamps, version numbers, provenance,
older bodies and page-group accounting. A head's body appears only in its
Markdown file; its manifest history row has `body: null`. Its SHA-256
checksum detects accidental body/metadata disagreement. Treat the original
commit ID, kept separately, as the trusted baseline. A checksum or a file
in the archive cannot establish that trust.

## Commands and prerequisites

Run `pnpm --silent pages:archive --help` for the four command forms. Use
`--silent` to keep pnpm from echoing locator arguments. Every database
argument must be explicit: `postgres:///name?host=/absolute/socket/directory`,
optionally with `&port=5432`. Credentials, TCP hosts, duplicate options and
all other URL options are refused. The tool uses the OS user's peer login.
It never imports LoR's pool, loads an env file, uses `DATABASE_URL`, migrates,
seeds, starts jobs or reaches a remote. It verifies `current_database()`,
the server port, a Unix connection and the server's socket directory before
reading pages or locking/writing a target. Export and compare use
`REPEATABLE READ READ ONLY`, with connection read-only mode enabled too.

### Socket identity as an ordinary owner

The archive, journal writer, serving preflight and backup share
`checkConnection` in `scripts/page-archive.ts`. It checks the database name,
Unix transport and server port, and uses `lstat` on `.s.PGSQL.<port>` to
require an actual socket. A symlink of the socket file is refused even if
connecting through it succeeds. A symlink of its directory remains valid.

When `pg_catalog.pg_settings` exposes `unix_socket_directories`, the requested
directory must resolve to one of the server's directories. A visible mismatch
refuses immediately. PostgreSQL 18 omits that row
for an ordinary owner, and querying `current_setting` directly fails with
`42501`. The scalar settings query returns `NULL` without aborting the
transaction. Only that absence selects this proof:

1. Generate a new random 64-bit advisory-lock key for this check.
2. Open a separate connection to the explicit socket, port and database,
   using the OS login, no password or SSL, and read-only mode. Verify its
   name, Unix transport, port and distinct backend PID.
3. Require that peer's `pg_catalog.pg_locks` view to show no matching granted
   shared lock for the inspected backend PID in the requested database.
4. Have the inspected transaction acquire a nonblocking shared transaction
   advisory lock on the key. Require the peer to observe it, matching both
   key halves, two-integer key namespace, database, PID, mode and grant.

The fresh absent-then-present signal prevents a coincidentally reused PID,
matching database name or stale lock from identifying another cluster.
The peer closes on success or failure. The proof lock lasts until the
inspected transaction commits or rolls back. It works inside repeatable-read
read-only transactions without writing tables, assigning rights or changing
server settings. Lock contention, unavailable peer connections and query
errors refuse without retries or permission-error catches. Hidden settings
require one extra connection slot for the duration of the check.

This supports a directly reachable local PostgreSQL 18 server with a trusted
socket directory and the OS user's ordinary peer-authenticated database owner.
It proves that the inspected backend belongs to the database reachable
through that socket. It does not authenticate a hostile proxy or server
controlled by someone who can replace that trusted socket. It creates no
standing authorization to enroll a writer or to access another database.

Use independently provisioned, dedicated PostgreSQL 18 test databases to
reproduce. An ordinary owner needs neither `pg_monitor` nor
`pg_read_all_settings`. The role should have no superuser, role-creation,
database-creation or replication rights. The archive suite migrates and
resets its two explicit databases; never use a valuable database here.

```sh
pnpm exec vitest run tests/page-connection.test.ts
LOR_ARCHIVE_SOURCE_URL="$archive_source_url" \
  LOR_ARCHIVE_TARGET_URL="$archive_target_url" pnpm test:page-archive
```

The pure suite covers visible settings, mismatched clusters with coincident
PIDs, stale signals, contention, TCP/database/port mismatches, unsigned key
representation and error propagation. The real socket suite reproduces the
permission refusal, verifies read-only checks, lock cleanup on commit and
rollback, repeated checks, wrong database refusal, directory aliases,
socket-file symlinks and hostile ambient libpq settings. It also withholds
the actual lock from a live backend to prove that metadata alone cannot pass.

Provision two disposable databases independently in a local PostgreSQL 18
cluster. The recovery name must end in `_test` and differ from the exported
source name, even when a different socket is used. This naming guard is
an operator contract, not proof that a database contains no valuable data.
Use an isolated cluster and two databases reserved for this rehearsal.
Apply the project's migrations separately. Prepare the referenced entity
and intent IDs in the recovery copy independently; the archive never
creates or changes subjects or operational rows.

The app's migration command seeds four pages. Recovery refuses any existing
page or history row, including those seeds. In a **disposable fixture only**,
clear its page tables explicitly after migrating and before restoring:

```sql
TRUNCATE public.page, public.page_version;
```

Choose paths and URLs yourself; the examples below refer to shell variables
set to your disposable destinations. Keep the archive outside an existing
repository and do not reuse a directory, including an empty one.

```bash
pnpm --silent pages:archive export --source "$archive_source_url" --out "$archive_repo"
# Save the reported revision separately as archive_baseline.
pnpm --silent pages:archive compare --source "$archive_source_url" \
  --repo "$archive_repo" --baseline "$archive_baseline"
pnpm --silent pages:archive restore --target "$archive_target_url" \
  --repo "$archive_repo" --baseline "$archive_baseline"
pnpm --silent pages:archive compare --source "$archive_target_url" \
  --repo "$archive_repo" --baseline "$archive_baseline"
```

Each baseline/revision must be a full 40-character commit ID. The baseline
must be the original root snapshot. Restore inserts all retained rows
with their actual integers and independently preserved timestamps, including
microseconds. It does not replay through the page API or fill version gaps.
The search vector is regenerated by PostgreSQL. Body bytes, labelled wiki
links and footnotes are preserved as UTF-8 text without newline conversion.
Malformed history or unmappable slugs (empty/trailing segments, oversized
paths) cause refusal before a snapshot is published.

The TypeScript API in `scripts/page-archive.ts` exports
`exportArchive(sourceUrl, newDirectory)`,
`compareArchive(databaseUrl, bareDirectory, baseline)`,
`restoreArchive(targetUrl, bareDirectory, baseline)` and
`applyArchive(targetUrl, bareDirectory, baseline, revision)`. They return
counts (and commit IDs where relevant); they never print content.
`exportArchive` also accepts an optional async `afterPagesRead(tx)` callback
for deterministic snapshot tests. It runs inside the read-only transaction.
`localDatabase` validates the narrow URL contract; `readSnapshot(tx)` is a
low-level reader whose caller owns transaction isolation. API callers must
handle exceptions privately; the CLI supplies sanitized diagnostics.

To rehearse editing in an ordinary editor:

```bash
git clone "$archive_repo" "$archive_edit_dir"
# Edit an existing pages/<slug>.md body. Leave manifest.json untouched.
git -C "$archive_edit_dir" add -- pages/topics/example.md
git -C "$archive_edit_dir" commit -m 'Revise the fictional example'
archive_revision=$(git -C "$archive_edit_dir" rev-parse HEAD)
# This is a local path, not a remote service. Never publish private pages.
git -C "$archive_edit_dir" push origin HEAD:refs/heads/rehearsal
pnpm --silent pages:archive apply --target "$archive_target_url" --repo "$archive_repo" \
  --baseline "$archive_baseline" --revision "$archive_revision"
```

`apply` requires a descendant revision with the identical file inventory
and manifest. Only existing Markdown body changes are accepted. Additions,
deletions, renames, executable files, symlinks, gitlinks and invalid UTF-8
are refused. Committed changes count; working drafts and indexes are neither
read nor changed. Check and commit your intended draft before selecting a
revision. The command reads only the immutable objects in the bare archive.

In one transaction, recovery locks subject tables against changes and both
page tables against ordinary writers. Restore checks emptiness; apply
compares **every** page/history field with the baseline. A missing subject,
competing edit or damaged input rolls back the entire write. Apply appends
`head_version + 1`, with the original title, `via = 'git-import'`, null
`source_ref`, a note naming both Git IDs, and the recovery timestamp. Git
IDs are not T3 threads. The old head survives even inside the UI's ten-minute
amend window. The complete expected result is compared before commit. A
second apply to the changed database is refused; this is one rehearsal
against a baseline, not an ongoing synchronizer.

Choose a private parent directory you control. Keep it and the archive
in place until export finishes. The command claims a fresh directory
exclusively and checks its identity before publishing and on return.
On the Linux host Git writes through the open directory descriptor in
`/proc`. On other hosts keep the path stable throughout the export.
Git uses no caller index, inherited Git configuration, hooks, filters
or replacement objects. One guarded `refs/heads/pages` update publishes
the complete snapshot.

A failed or interrupted export can leave private objects on disk. The
command never deletes the destination or reuses it on retry. If a failure
comes after publication, a complete ref may already exist. Inspect the
directory you created and check any ref with `compare`. Use a fresh path
for another export. CLI diagnostics contain fixed reasons and counts
and omit SQL errors, content, slugs, database URLs and repository paths.

## Where pages are used today

| Consumer | Current store and behavior | Work before any future switch |
| --- | --- | --- |
| API and `lor page` | [API](../src/server/api/v1.ts), [CLI](../cli/lor.mjs) call the [database page store](../src/server/memory/pages.ts) for create/read/update/history. | Keep IDs, stale-base behavior, history, diff, revert, provenance and footnote warnings. |
| `lor changes` and `/api/v1/changes` | [The changes feed](../src/server/memory/changes.ts) joins versions to their pages directly. | Preserve the time window, page identity, provenance and ordering of recent changes. |
| Notebook `/notes` | [Editor and graph](../src/routes/notes.tsx), [server functions](../src/server/functions/memory.ts), [wiki parser](../src/shared/wiki.ts) use database pages for autosave, take-back, history, backlinks and labelled links. | Decide one writer and preserve conflict and UI amend semantics. |
| Search | [Page search](../src/server/memory/pages.ts) and [global search](../src/server/memory/search.ts) use PostgreSQL generated search and trigram indexes. | Reindex the selected store and verify ranking, snippets and links. |
| Digest and assistant | [`lor context`](../src/server/memory/context.ts) loads `in_digest` pages, with `agent` and `me` first. [Task context](../src/server/graph.ts), [brief](../runner/brief.sh), [nightly](../runner/nightly.sh), [mail](../runner/mail.sh) and [work](../runner/work.sh) rely on database guidance and page commands. | Preserve owner control of digest membership and the existing assistant launch contract. Importing a file grants no role or authority. |
| Seeded guidance/capture | [Seed](../src/db/seed.ts) creates `agent`, `me`, `messaging-rules`, `inbox` once; normal writers subsequently edit them. | Prevent reseeding or routing from creating competing copies. |
| Entity and project links | [Entities](../src/server/memory/entities.ts), [person functions](../src/server/functions/memory.ts) and [project graph](../src/server/graph.ts) join page subject IDs in the database. | Preserve subject IDs and one-page-per-subject rules. Recovery requires subjects to exist already. |
| Weekly review | [Review](../src/server/review.ts) reads/writes `weeks/<iso-week>` through the page store and stale-base checks. | Decide where generated/day/week records will be written; none are excluded by export. |
| Today and `lor day` | [Today functions](../src/server/functions/today.ts) and [day API](../src/server/api/v1.ts) read `days/<date>` and `briefs/<date>` directly from PostgreSQL. | Reconcile direct reads alongside page API routing. |
| Phone capture and panels | [Device](../src/server/device.ts) appends a note to the database `inbox`; task/ask captures create operational intents/work. Panels read the database brief. | Preserve capture append behavior and keep operational work in LoR. |
| Wall display | [Wall/device](../src/server/trmnl/device.ts) reads the day's database brief for its next action. | Keep the brief's lead and fallback selection correct. |
| Independent file Notebook | [File access](../src/server/notebookFiles.ts), `/notebook-files`, uses `LOR_NOTEBOOK_DIR`; it has no page-store history, subject or digest integration. | It remains independent; exporting does not configure it or prove feature parity. |

Guidance, inbox, daily, weekly, briefs, authored and unknown groups are all
exported and restored. Their group field is accounting, not a routing or
future writer decision. Operational tables, files in the independent
Notebook and credentials are outside this archive.

## Verification, rollback and final reconciliation

The focused suite requires two explicit, disposable URLs. It migrates and
truncates public tables **only in those two test databases**, then uses only
fictional fixtures. It fails when settings are missing or not distinct
local `_test` destinations. Do not point it at a shared test database.

```bash
export LOR_ARCHIVE_SOURCE_URL="$archive_source_url"
export LOR_ARCHIVE_TARGET_URL="$archive_target_url"
pnpm test:page-archive
pnpm test
pnpm typecheck
```

The fixture has 12 pages, 24 retained versions (1 and 4 per page), every
group, two subject references, exact microseconds, different historical
and current titles, digest flags, null/empty metadata, Unicode, CRLF and
unterminated bodies. Operational fixtures include an entity, project,
queued task/work, observation, mail cursor and wake queue. Tests compare
all public operational tables before/after recovery. A deterministic API
test commits a source edit between the two SELECTs and attempts a prohibited
write on the exporting transaction. Other tests run the actual CLI, damage
commits, race publishers, kill export before publication and preserve dirty
caller/editor indexes and drafts.

No browser, phone, wall, production build, real data, live backup or client
switch is exercised. This suite proves an offline recovery path. To undo a
rehearsal, discard only its disposable database and archive; source rows and
live routing never change. There is no destructive rollback command in the
tool. To undo an applied edit for another rehearsal, restore the pinned
baseline into a newly prepared empty test copy. Keep the Git edit and the
competing database edit when recovery refuses; reconcile explicitly rather
than retrying over the conflict.

Before a separately authorized live switch, stop/drain **all** page writers
(UI, API/CLI, assistant runs, capture, weekly review and seed-on-boot), take a
fresh full database backup, prove that backup restores, and export/compare a
final snapshot after draining. Reconcile committed Git edits and any final
database changes into one agreed result, verify subjects/history and each
consumer above, then enable exactly one writer. Keep the old database and
restore-tested backup. Returning to the old writer after new edits requires
a final reconciled transfer and verification, not merely changing a path.
Routing consumers, activation, publication and removal of originals remain
separate decisions.
