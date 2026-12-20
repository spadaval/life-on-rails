# Enroll dated pages without losing the previous writer

`scripts/dated-writer.ts` exposes the operator path for valid
`days/YYYY-MM-DD` and `weeks/YYYY-wWW`. It shares `page-writer-core.ts` with
`TopicWriter`, calls the real create/update transactions in `pages.ts`,
and publishes to `refs/lor/dated-pages`. Ordinary unconfigured installs open no
vault. Serving integration is explicit, as described below; there is no startup DDL or automatic
enrollment on boot. The topic interface remains at `scripts/topic-writer.ts`.

The file step is mandatory. `scripts/dated-files.ts` supplies the real vault
adapter used by the explicit serving integration. The durable disposable
adapter in `tests/dated-writer/disposable-files.ts` exercises the ordering;
it does not install ordinary vault files and is refused outside `*_test`.
The operator path accepts an existing ordinary Git vault, including other
refs, staged entries and unrelated dirty files. It never initializes that
vault or requires it to be a test repository.

## Explicit operator interface

Pass `DatedOptions` with `databaseUrl`, canonical absolute `repository`,
clean relative `prefix` and a trusted `DatedFiles` implementation. The narrow
database URL requires an explicit local Unix socket, database and optional
port. The connection verifies the actual database, port and socket. There
is no connection chosen from the application defaults. Standalone commands
should set `LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1` before importing page helpers,
which use the application's clock module. Disposable adapters require both.

1. Drain all writers, including ordinary file editors. Independently restore
   a fresh SQL backup into a dedicated copy before switching an installation.
2. Explicitly mark the selected existing repository and prefix with
   `prepareDatedRepository(repository, prefix, DATED_CONFIRMATION)`. This
   creates only `.git/lor-dated-writer.json`, exclusively and with mode 0600.
   It never stages files or updates a branch or capture ref.
3. `DatedWriter.inspect(options)` is read-only. It returns `members`, `pin`
   and the exact selected snapshot. Review and retain this inventory and pin.
   Malformed dates, nonexistent ISO weeks, subject bindings, digest members,
   symlink components and destinations containing a different body refuse.
   A destination may be absent or an ordinary file containing the exact body.
4. `DatedWriter.activate(options, members, pin, DATED_CONFIRMATION)` rechecks
   the whole pin and exact inventory under the publisher and table locks.
   It installs the dedicated version-1 SQL schema/guards explicitly, then
   publishes the baseline, completes the file step and commits its SQL view.
   Record `writer.status().baseline` as the pinned root and retain it.
5. Use `DatedWriter.open(options)` to resume an already active installation.
   It reconciles prepared/published work before returning. It never installs
   guards or reactivates an inactive installation.

The exact confirmation text is exported as `DATED_CONFIRMATION`:
`enroll dated pages in this database and vault`. It binds an explicit operator
action; it is not a password or a request for interactive approval.

`scripts/dated-pages.ts` exposes the same operations through `pnpm exec tsx`.
Supply only the options listed for the chosen command, once each.
The CLI checks required arguments and reads any import file before it
loads the adapter or opens the writer. Opening can reconcile a pending
commit. Use a positive decimal version and the SHA-256 of the saved UTF-8
bytes, including any BOM and final newline.

Every command requires `--repository` and `--prefix`. Except `mark`, each
requires `--database-url` and an absolute `--adapter` module. That trusted
module exports `createDatedFiles({repository,prefix})`. There is no default
adapter and no import from user settings. The adapter is executable operator
code, never a module named by a page or an untrusted note.

- `mark --confirmation <text>` installs the local marker.
- `inspect` prints the snapshot, inventory and pin. Keep the output private.
- `activate --inventory <json-member-array> --pin <pin> --confirmation <text>`
  activates exactly that reviewed preflight.
- `status` reports the synchronized baseline/revision, members and sessions.
  `reconcile` finishes a durable publication or refuses an unresolved file step.
- `edit --slug <slug> --version <n> --session <id>` persists file ownership.
  `release --slug <slug> --session <id>` releases a clean saved session.
- `import --slug <slug> --version <n> --file <saved-draft> --digest <digest>
  --operation-id <id>` explicitly imports the verified saved bytes.
- `rebuild --baseline <oid> --confirmation <text>` rebuilds a missing dated
  group in a schema-ready explicit database. Unrelated pages may coexist;
  any dated candidate, selected ID or selected slug collision refuses.
  Rebuild can install the files in a fresh tree or finish an interrupted
  file change from the verified parent revision. Keep the existing file
  state and drafts together. An ordinary reopen still requires the
  original file installation. See [two interrupted saves](installed-topic-writer.md#drafts-sessions-and-recovery).
- `reverse` reconciles and returns the latest selected rows to ordinary SQL.
  Pending sessions and unclaimed drafts must be resolved first.
- `remove-guards --confirmation <text>` removes only the four triggers after
  reversal. It keeps the versioned schema, ownership rows and inactive marker.
- `restore-guards --confirmation <text>` explicitly restores those triggers
  after a compatible schema/state restore. It checks the installation, pinned
  baseline, every dated ID and slug, and the exact recorded projection
  before changing triggers. If an extra day or week appeared while the
  guards were absent, preserve the copy and compare it against the backup
  before proceeding. Do not delete a page to force restore. It preserves the
  active/inactive state. It is never a startup repair or an activation command.

## Writer and file-adapter contract

The returned writer supports `read(tx => ...)`, `ensureFresh`, `status`,
`create(CreatePageInput, operationId?)`, `update(UpdatePageInput, operationId?)`,
`beginSession`, `endSession`, `importFile`, `reverse`, `teardown` and `close`.
Subject/digest edits refuse; the ordinary `PageView`, `UpdateResult`, stale
base, append formatting, exact find, warnings, dry run, no-op and UI amend
semantics remain the page helper's. Only valid new dates automatically join
membership. An external file cannot create a missing date through `importFile`.

Identified creates and updates retain their canonical request and outcome in
Git receipts. Retry with the same ID after a missed response. A matching
receipt reports `already-published` with the original page ID/version, even
after later edits or rebuild; a different request reports `operation-id-reused`.
Legacy creates without IDs serialize on slug uniqueness and return
`page-exists` on repetition. Append requires an ID. Dry runs and content
no-ops consume no receipt. File imports use `via=file`, `source_ref` equal to
the operation ID, `note=file-edit` and a new retained version, never a UI amend.
A clean import may release its session without creating a page version.
The publisher still verifies the new Git head before advancing SQL.
An app save to an owned note returns `file-session`. A stale import returns
`stale-base` with the current body and version so the operator can compare
and retain both drafts. A repeat create without an ID still reports
`page-exists` even if that page now has an open session.
The draft digest is `fileDigest(body)`, exported from `dated-contract.ts`: SHA-256
of the exact UTF-8 file bytes, including CRLF and any final newline. The real
adapter must show the published/draft difference before an operator imports it.

Every publisher holds the dedicated SQL advisory lock. It first verifies
the control format, installation identity, active state and all four enabled
triggers. It then verifies Git ancestry and the exact prior SQL projection.
A read callback runs under the same lock with SQL write authorization removed.
Raw SQL sees only the last committed view and cannot attest freshness.
Unconfigured/old processes cannot write dated slugs, enrolled IDs or their
history, move an unrelated page into that group, or truncate the page tables.
Other pages, including briefs, continue through ordinary SQL. These are
coordination guards, not protection against a privileged database owner.

Publication ordering is:

1. Prepare immutable Git objects and a durable local journal naming the exact
   previous/candidate head. This journal permits recovery of a prepared commit
   after process loss, rather than accepting an arbitrary descendant.
2. Advance only the dedicated direct ref with compare-and-swap and no dereference.
   Symbolic refs and foreign heads refuse. Never touch another ref or caller index.
3. `files.install(context)` must idempotently install/recover the file step.
   `files.verify(context)` must verify the synchronized revision and safe paths.
   A conflict preserves both the Git edit and saved draft and refuses completion.
4. Commit the prepared SQL mutation and matching projected revision only after
   file verification. Recovery projects only changed pages/history, then compares
   all selected rows exactly. Successful application saves also retain the real
   transaction's original mutation rather than rewriting unrelated pages.

`FileContext` contains the repository/prefix, revision, previous and target
snapshots, authoritative sessions and changed body slugs. Each callback gets
an isolated copy. `preflight` verifies clean selected destinations without
writing; `writable` refuses an owned session or unclaimed saved draft for a
single target, including a proposed first-create path. `importDraft` rechecks
an explicitly supplied digest under the lock and returns the exact saved body.
The core rechecks the current version and body before publication.

Session ownership and its published base are in the versioned manifest.
Restart and rebuild retain them. Other pages remain writable while one note
is owned. Repeating an identical session-open does nothing. Closing a saved
clean session publishes only its release, without changing page history.
An editor's unsaved buffer remains outside any filesystem protocol.

`publication-pending` identifies durable prepared/published work whose file or
SQL completion failed. Reconcile before accepting another save; retain the
same draft and operation ID. The shared core retains its existing
`topic-writer-unavailable` storage-refusal code for both modes. Page validation
and caller errors keep their existing types; storage diagnostics do not expose
vault paths. A failed reconcile never invokes a gated read callback.

## Backup, restore and reversal

The ordinary PostgreSQL backup alone is insufficient for an active dated
installation. Drain app, agent and file writers and confirm editor saves.
Take the SQL dump first, including `lor_dated_writer`, `public.page` and
`public.page_version`; pin and locally bundle the dated ref; then copy visible
files, pending/displaced drafts, adapter state and `.git/lor-dated-writer.json`.
Record and compare the ref, projected revision, sessions and file digests
before and after capture. Refuse any change. Keep the previous database copy
and pinned baseline through the next successful backup/restore.

On clean explicit targets restore the database's normal schema independently.
Restore the local Git bundle and marker, files and adapter state before opening
the writer. A full database dump should include the control schema and the
triggers on the public tables. A schema-filtered dump of only
`lor_dated_writer` does **not** include those public-table triggers; explicitly
run `restore-guards` and verify them before serving anything. A missing guard
causes `open` to refuse. Do not replay Drizzle migrations over an independently
prepared schema. Rebuild from Git when the dated SQL group is absent; compare
exact retained rows, provenance and control pages before routing clients.
Never serve two databases as publishers against the same private ref.

`reverse` verifies the latest files and SQL group and atomically sets SQL
ownership inactive. It retains Git, the marker, files, history and receipts.
An ordinary write can then advance SQL while the ref remains frozen. A stale
configured writer, file command or restarted process refuses after reversal,
including after trigger removal. No cleanup deletes originals or the durable
inactive schema. Re-enrollment of that installation is deliberately refused;
this is a one-way handback, not an automatic mode toggle.

## Isolated evidence and limits

Set explicit, distinct `LOR_DATED_SOURCE_URL` / `LOR_DATED_TARGET_URL` local
`*_test` URLs for dedicated empty schema-ready databases. Set `DATABASE_URL`
and `LOR_TEST_DATABASE_URL` to the source, `PGHOST` to its socket directory,
`LOR_ENV_FILE=/dev/null` and `LOR_NO_JOBS=1`. Run `pnpm test:dated-writer` after also setting the third restore URL
described below. No migrations run; the suite clears page rows and its dedicated schemas.
Use `LOR_TOPIC_SOURCE_URL` / `LOR_TOPIC_TARGET_URL` with the same dedicated
copies for the separate topic and unchanged memory regression suites.
Run those suites sequentially because they clear the same fixture databases.

The dated suite covers ordinary vault adoption, unrelated refs/index/drafts,
calendar/week boundaries, sparse history, CRLF and a missing final newline,
create receipts, legacy duplicates, competing creates, file sessions,
post-publication failure, process death at publication/file/SQL boundaries,
exact rebuild, guard dump/restore and inactive reversal. A 75-page,
88-version fixture with 10 later saves measured approximately 463 ms to
enroll, 16 ms per verified read, 84 ms per save, 199 ms to reopen and
260 ms to rebuild on the development host. Unrelated page `xmin` values
remain identical after the saves. Reads batch missing Git blobs; immutable
object/state caches avoid rereading every body per ancestor. Saves reuse
unchanged blob/tree objects.

The real adapter and its race/backup evidence are described below.
Client/browser integration is described below. These measurements cover
process loss, not a power-cut filesystem test or an unbounded history. Cached manifests/snapshots
consume memory proportional to retained Git history. No live vault, settings,
service, database, deployment or outbound send was used in this rehearsal.

## Ordinary vault files (`lor-dwp5`)

The production adapter is `scripts/dated-files.ts`. Supply its absolute
module path as `--adapter`; it exports
`createDatedFiles({repository, prefix}): DatedFiles`. The existing
`DatedOptions`, `FileContext` and writer methods are unchanged. For the next
client implementer:

```ts
import { createDatedFiles } from "./dated-files.js";
import { DatedWriter } from "./dated-writer.js";
const files = createDatedFiles({ repository, prefix });
const writer = await DatedWriter.open({ databaseUrl, repository, prefix, files });
// writer.read, create, update, beginSession, endSession and importFile
// retain the interface and errors described above. Close on shutdown.
```

Configuration must explicitly select this adapter and installation. There
is no startup enrollment or environment default. Explicit serving registration
and the ordinary clients are described below.

The adapter requires Linux `/proc`, local filesystems supporting directory
fsync, and a `.git` directory on the same filesystem as the selected files.
It creates only selected bodies, missing parent directories and private
`.git/lor-dated-files/` state (0700, files 0600). It does not open the index,
advance HEAD or any unrelated ref, initialize Git, run hooks or contact a
remote. Existing ordinary files with equal bytes are adopted. Symlinks,
unrelated hardlinks, non-regular files, unsafe prefixes, different destination
bytes and directories moved during an operation refuse. CRLF, a UTF-8 BOM and a
missing final newline survive. A normal editor rename is accepted; an
inode change by itself is not a draft.

Every replacement prepares and fsyncs the new bytes and journal first.
It then moves the actual destination to a uniquely named private `.draft`
and verifies those displaced bytes. An exclusive hardlink installs the
new file without replacing a new arrival; its temporary second link is
removed before acknowledgment, only while both paths still identify that
inode. Restart, read-only status and backup recognize only the two links
named by the pending journal, with matching device/inode and a link count
of two. A third link, an unrelated pair or a symlink still refuses. The two
directory entries and the state file are fsynced.
The adapter retains displaced files and unused prepared `.next` files;
there is no automatic cleanup or retention limit. These files are recovery
copies, not editable originals. A conflict stops SQL advancement while
both the Git publication and editor bytes remain available.

### Editing and returning ownership

Use the existing CLI with these common explicit arguments (shell variables
below are operator-selected values, not configuration defaults):

```sh
export LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1
OP=(pnpm exec tsx scripts/dated-pages.ts)
FLAGS=(--database-url "$DB" --repository "$VAULT" --prefix "$PREFIX" --adapter "$ADAPTER")
"${OP[@]}" edit "${FLAGS[@]}" --slug days/2026-12-01 --version 4 --session editor-01
"${OP[@]}" files-status "${FLAGS[@]}"
```

`edit` returns the relative file path and ownership identifiers. Open that
file normally. Save and close the editor before returning ownership.
`files-status` is read-only and works even if writer opening refuses a
pending conflict. It reports each published version, session, file path,
clean/draft/missing/invalid-UTF-8 state, digest and the complete published/draft difference.
It lists recovery paths and untracked files in the `days` and `weeks`
directories under the prefix. It skips their siblings. This command reads
Git and saved files. It can print private text. Keep it local. Ordinary `status`
continues to report the verified SQL/Git state and may reconcile first.

Compare the difference before importing. Use the reported version, digest
and the visible file itself; the CLI and adapter both verify its exact bytes.
The same command imports a saved draft made without a session:

```sh
"${OP[@]}" import "${FLAGS[@]}" --slug days/2026-12-01 --version 4 \
  --file "$VAULT/$PREFIX/days/2026-12-01.md" --digest "$DIGEST" --operation-id file-edit-01
"${OP[@]}" release "${FLAGS[@]}" --slug days/2026-12-01 --session editor-01
```

An import releases ownership. Use `release` only to abandon a saved clean
session, without a page version. A clean import is also a no-op. Changed
imports create a retained version attributed to `via=file`, never amend a
UI save. Reuse the same operation ID and original request after a missed
reply. Do not replay an append with a new ID. `stale-base` returns the new
published version/body; retain the external draft and compare again.

A changed or missing unowned file blocks app writes to that note. Other
notes remain writable. Restore a missing file from a verified saved copy
or the published Git body before returning it; never erase it to clear a
refusal. A new external date cannot create a page by import. Keep its bytes
in a separate private file, create the date through LoR, then deliberately
save/import that draft against the created version. No watcher or automatic
merge guesses which side wins. Unsaved buffers remain outside this protocol.

### Resolving a conflict while rebuilding a copy

A rebuild can find a pending edit with a missing file or a different
saved draft. Keep the copy offline. The refused rebuild has no SQL owner
yet, so the ordinary `resolve-files` command cannot authorize that file.
Use `files-status` on this copy. Inspect the pending version and every
saved or displaced draft. Retain the original backup.

If the published Git body should take the working path, repeat the
rebuild with the observed fingerprint and both confirmations.

```sh
"${OP[@]}" rebuild "${FLAGS[@]}" --baseline "$BASELINE" \
  --confirmation 'enroll dated pages in this database and vault' \
  --observed "$OBSERVED" \
  --file-confirmation 'retain all drafts and finish the published file'
```

The command requires a target with no dated owner or colliding pages.
It checks the pinned history and the inspected files under the rebuild
lock. A changed fingerprint refuses. This can recreate a missing working
file. Displaced drafts stay in private recovery storage. Check the result
again with `files-status` before reopening any writers.

### Resolving a published file conflict

Drain all writers. Read `files-status`, compare `difference`, `recovery` and
`state.pending`, and retain the private recovery copies. If the Git body
should finish publishing, use its exact `observed` fingerprint:

```sh
"${OP[@]}" resolve-files "${FLAGS[@]}" --observed "$OBSERVED" \
  --confirmation 'retain all drafts and finish the published file'
"${OP[@]}" reconcile "${FLAGS[@]}"
```

`resolve-files` records approval only; it does not reconcile or advance SQL.
Resolution authorizes the observed visible, displaced and current candidate
digests under the publisher lock. If the pending note is missing, it also
records explicit permission to recreate that destination. This is the
recovery path for a file removed before displacement: inspect its missing
status, resolve that fingerprint, then reconcile. A missing file outside a
pending publication still needs the verified copy described above.

A rename or in-place editor save after link creation, including just after
the staging link is removed, stops publication without acknowledging SQL.
Inspect and resolve it with the same two commands. An altered candidate
requires approval too. Reconciliation retains surviving drafts and re-stages
a missing or changed candidate from the verified immutable Git body under
a fresh UUID. It fsyncs the new candidate and journals its name before
linking it; it never overwrites a surviving `.next` file. If interrupted
again, resume with `files-status` and `reconcile`.

Reconciliation keeps every displaced file; a further unknown arrival
refuses again. An intervening failed reconcile can add a recovery copy,
so inspect again before resolution. To use an
editor draft instead, first finish the Git publication, copy the selected
recovery draft to the visible file, inspect its difference against the new
base, then import with that version/digest and a new operation ID. Never
edit `state.json` or delete a recovery file to force progress.

### Private backup and isolated restore

For an installed topic group beside this journal, use the matched scheduled
capture and repeatable offline commands in [page recovery](page-backup.md).
Those commands also verify and restore the older dated-only sets below.

The existing nightly command remains `scripts/backup-postgres.sh` from the
selected release. It resolves its loader relative to that script, so it also
runs from outside the checkout with Node 22 and `/usr/bin:/bin` on PATH.
It needs that release's installed dependencies, Git and PostgreSQL client
tools. This change does not install a release or alter the timer or service.
Activation is still a separate, explicit operation.

The command parses the normal LoR env file as data, with existing environment
values taking precedence. It reads only `DATABASE_URL`, `LOR_DATED_MODE`,
`LOR_DATED_REPOSITORY` and `LOR_DATED_PREFIX`. Without a configured database
it retains the original local `life_on_rails` socket target. Only explicit
local socket URLs are accepted. It does not import the app's configuration
or start jobs. Output reports the backup kind or a generic refusal, without
vault paths, note names or contents.

The launcher prefers the service runtime at `~/.local/opt/node/bin/node`
and falls back to `node` on PATH for development. Leave `LOR_ENV_FILE` unset
to use the default settings file. Explicit empty or missing paths refuse.
Blank values for all three dated settings select ordinary serving. Each
dump uses the verified database name, local socket, port and current system
user. Inherited `PG*` settings cannot redirect the dump.

SQL ownership is inspected under the dated publisher's advisory lock before
choosing the backup form. With no dated ownership or dated settings it saves
a custom-format `lor-*.dump` under the existing private
`~/.local/share/life-on-rails/backup` directory. Keep the current dump and the six most
recent previous successes by modification time, including the original
naming scheme. A clock change cannot rotate away the current dump. Later
names win timestamp ties. Failed dumps remain as `.dump.partial` and do not count toward
retention. Unrelated backup files are left alone. Verify a SQL dump with
`pg_restore --list "$DUMP"`, then restore it into an independent empty
database with `pg_restore --no-owner --no-acl --exit-on-error --dbname
"$RESTORE_DB" "$DUMP"`. Compare the rows and read a page through a fresh
client before using the copy.

An installed dated control schema requires matching explicit database,
repository and prefix settings. Active ownership additionally requires
`LOR_DATED_MODE=git` and all four enabled write guards. Missing, incomplete,
mismatched, disabled-active or unenrolled Git settings refuse. Reversal
retains the inactive control schema. Clear all three dated settings for
the app. Give the backup command its own private settings file using
`LOR_ENV_FILE` in the backup service only. Keep the matching database,
repository and prefix there with `LOR_DATED_MODE=off`. This preserves
history and saved drafts alongside SQL changes made after reversal.
Without those backup settings the command refuses to rotate any dumps.

Dated captures use the same machinery as the explicit operator backup below.
Each gets a new `lor-*.dated` directory. Dated sets, incomplete captures and
earlier SQL dumps are retained without automatic deletion. Check space and
remove only sets you have deliberately retired after verifying another copy.

The backup holds the publisher lock and SHARE locks on page/history tables
through capture. SQL writes to those tables wait; PostgreSQL dump reads can
proceed. Dated control and member tables are also held stable. The dump uses
an exported PostgreSQL snapshot, before any Git/file artifacts are written.
It includes the whole database, not just pages. The command never opens or
reconciles the writer, so a saved pending publication remains available for
explicit recovery on restore. Other database tables retain normal pg_dump
snapshot semantics.

For a deliberate operator backup, drain app, agent and file writers and
save and close editor buffers. Run:

```sh
"${OP[@]}" backup "${FLAGS[@]}" --destination "$NEW_PRIVATE_BACKUP"
```

The destination must be a new absolute directory outside the vault. The
command makes it 0700, dumps the complete selected database first (custom
PostgreSQL format), bundles the dated ref with all reachable pinned
history and any journaled candidate prepared before the ref advance. It
copies the two dated directories under the prefix (`days/` and `weeks/`),
the marker and adapter state to `files.json`. This file holds relative
names and base64 bytes. It preserves pending
and displaced drafts and open sessions, including a Git head newer than
SQL. Before/after comparisons cover the ref, marker, selected files,
recovery state, SQL control and every page/history field. A changed capture
refuses and has no `COMPLETE.json`; retain that partial capture. Completion
records the baseline, projected revision and SHA-256 of all three artifacts.
Verify those hashes before restoring. This is a dated installation backup;
unrelated vault directories and refs need the vault's own backup.

Ordinary text editors do not take the SQL lock. Saved file bytes are covered
by the before/after comparison, but there is no atomic filesystem snapshot
against an arbitrary editor, Git command or file sync tool. Quiesce those
tools for a guaranteed capture. A later save belongs to the next backup;
unsaved editor buffers are never captured. A refusal preserves the previous
successful backup and the incomplete capture and does not retry or rotate.

Restore only into a clean, independent database and new vault. Never use
`--clean` against a database containing data to keep. With writers still
drained:

1. Check `COMPLETE.json` and artifact hashes. Use `pg_restore --no-owner
   --no-acl --exit-on-error --dbname "$RESTORE_DB" database.dump` into an
   empty database. A disposable schema-ready target may use `--clean
   --if-exists`. The full dump restores public guards and their schema.
   Do not rerun migrations over it.
2. Initialize the new ordinary vault. Run `git --git-dir "$RESTORED/.git"
   bundle unbundle dated.bundle`, then `update-ref refs/lor/dated-pages`
   to the exact recorded revision. Never fetch from a remote.
3. Decode `files.json` into the new vault, preserving missing files. Validate
   every name is relative, has no traversal and is in a dated directory
   (`days/` or `weeks/` under the recorded prefix), `.git/lor-dated-files/`, or the exact marker path. Create directories
   0700 and files exclusively with 0600; refuse symlink components and existing
   destinations. The two entries of a pending staging pair restore as
   independent regular files with identical bytes; recreating the hardlink
   is unnecessary. Do not apply backup paths to an existing owner's vault.
4. Compare the restored SQL rows, revision, baseline, sessions, file and
   recovery digests. For this deliberate offline relocation only, update
   `lor_dated_writer.control.repository` to the new canonical vault path in
   the independent restored database. No source database or settings change.
5. For active ownership, inspect `files-status`. If the backup captured an unresolved race, use its
   restored fingerprint and the resolution command above. Open/reconcile the
   restored writer. Import any owned saved draft, then compare exact retained
   rows and unrelated control pages. Never run source and restored databases
   as publishers against the same vault.

For an inactive, reversed installation, keep dated mode off and verify the
restored SQL with ordinary clients. Retain its frozen Git and files without
opening or reconciling the dated writer. SQL changes made after reversal
are authoritative and can differ from frozen Git. Do not rebuild that old
Git projection over newer SQL or try to reactivate it by restoring guards.

Reversal remains `reverse`, followed by optional `remove-guards` from the
existing interface. It refuses pending drafts/sessions, preserves files and
Git, and leaves an inactive marker. Verify a later ordinary SQL write changes
neither frozen Git nor the retained files.

The real-adapter suite uses fictional vaults and three explicit, distinct,
pre-migrated local `*_test` databases. In addition to the source and target
environment above, set `LOR_DATED_BACKUP_URL` to the third disposable restore
copy. `pnpm test:dated-writer` covers editor renames with/without ownership,
new-file refusal, missing files, attribution, dirty-index interruption at
eight file/Git/SQL boundaries plus the pre-ref journal, rename and in-place
saves after linking and unlinking, explicit missing-destination recovery,
refusal of competing edits after approval, another kill during candidate
re-staging, and rejection of unrelated hardlinks and symlinks. It also covers
directory moves, a changing backup, and full isolated restore of both a
displaced draft and an attached staging pair, each alongside another note's
owned saved draft. Topic suites remain
sequential regressions. These are process-loss tests; no power-cut hardware
test, network filesystem, live data, deployment or client/browser activation
was exercised.

The existing shell entry point also has a two-database regression suite.
Use only dedicated, pre-migrated, empty local socket databases. Set `PGHOST`
to their private socket, `DATABASE_URL` and `LOR_TEST_DATABASE_URL` to the
source `*_test` URL, and `LOR_BACKUP_TARGET_URL` to a different `*_test` URL
on that same socket. Both databases are reset by the suite. Then run:

```sh
LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1 \
  pnpm test:dated-writer tests/dated-writer/backup-postgres.test.ts
pnpm typecheck
bash -n scripts/backup-postgres.sh
git diff --check
```

The suite invokes the executable shell script from outside the checkout,
using a fictional HOME and `/usr/bin:/bin`. It restores a later edit and
owned saved draft without access to the source vault, verifies checksums,
SQL rows, receipts, sessions, Git history, file status and write guards,
and reads through a fresh writer. It also restores displaced and attached
pending file states, checks reversal, seven-success rotation, failure
retention, missing configuration/vaults, queued app writes, and a concurrent
editor save. Controlled FIFO boundaries exercise the actual pg_dump command
without sleeps; no installed services or schedules are used.

## Serving the activated installation (`lor-sknk`)

After the independent restore and explicit activation above, set these three
values together in the operator's private env file:

```dotenv
LOR_DATED_MODE=git
LOR_DATED_REPOSITORY=/absolute/private/vault
LOR_DATED_PREFIX=Journal
```

`DATABASE_URL` must explicitly name the same local Unix-socket database that
activation checked. Dated serving refuses a missing explicit database selection
before consulting the default pool or vault. There is no separate serving
database, adapter module,
automatic enrollment or startup DDL. The server selects the real `dated-files`
adapter and opens only the activated installation. Startup attempts this with
jobs off too. The shared page boundary also initializes lazily for dev and
direct handler calls. One pool has one publisher for both days and weeks,
including future valid dates. Registration refuses a second publisher.

All three settings empty preserves ordinary mode on an ordinary database.
Partial configuration, an unactivated repository, missing storage or an
inactive installation refuses dated access. A process missing its settings
checks the active control marker and refuses dated/mixed reads; the database
guards also refuse older writes. A failed dated open does not stop independent
brief or unrelated page reads. These settings do not select the Notebook
capture folder or the topic trial. Test launchers clear all three values.

Today verifies the past day's write-up and reports an unavailable dated view
without hiding its independent timeline. Its current morning brief, the
phone's brief and the wall's brief continue to read LoR. `/day` preserves the
exact original body in JSON; only the rendered Markdown section is trimmed.
Review verifies its ISO-week note, keeps a null version for a genuinely missing
week, and shows unavailable separately from missing. Notes, searches, links,
history, changes and recent context use the same verified projection. Mixed
results refuse or explicitly report unavailable rather than pass stale rows as
fresh. An already mounted Notes editor retains its last view with the failure
shown; it keeps the exact unsaved buffer across focus and refused saves.

Notes and Review show the relative Markdown destination. Notes labels imported
versions as written by the file editor, including history. For an owned or saved
file draft, keep the browser text and run `lor-journal review days/YYYY-MM-DD`
(or `lor-journal review weeks/YYYY-wWW`) locally using that note's actual slug.
That separate local command offers the simpler single-file review/import path;
the explicit operator commands above remain the recovery interface. No absolute
vault path is included in UI results or storage errors.

`lor page create` and POST `/pages` accept optional `--operation-id` /
`operation_id`, like updates. Retry the same request and ID after a lost reply.
An identified retry reports `already-published`; a legacy duplicate without an
ID reports `page-exists`. Review keeps one request, base and ID per save attempt;
a retry after a lost reply submits those original bytes even if the user has
already typed a later draft. It keeps that later text for a subsequent save.
A stale Review save offers **Compare current note**, shows the current text,
and lets the user use that version as the base without discarding the draft.
There is no automatic replacement or merge for a stale Review save.

### Repeat the synthetic client/browser trial

Use the three distinct disposable database URLs described earlier. Never run
migrations against those prepared databases. Run checks serially:

```sh
pnpm test:dated-writer
pnpm test:topic-writer
pnpm test:topic-memory
pnpm typecheck
pnpm test --maxWorkers=1 --no-file-parallelism
```

The dated client suite drives the real nightly CLI on loopback `:3983` and the
real API handlers: identified and legacy first creates, dropped replies,
competing creates, future membership, Review at 1 January in the preceding ISO
year, history/amend/revert/take-back, links, searches, context, changes, exact day
JSON and trimmed output, session refusal, disconnect, post-publication loss,
reversal and a later ordinary edit. Its separate child checks production boot
with `LOR_NO_JOBS=1`, no setting, partial/unactivated settings, active ownership
and inactive ownership. No boot path creates guards. The vault/core suites run
the full independent dump/restore, frozen inventory/final delta, interrupted
publication, file/app edits, new dates, exact rebuild, fresh backup/restore and
reversal sequence against these synthetic copies. They compare exact retained
rows/provenance, counts, controls, sessions, body/recovery bytes and unrelated
Git/index state. They do not establish power-loss durability on real hardware.

For browser input use the verify-lor skill's shared preview browser with a
light Vite fixture, following the same isolated loopback procedure as the
Notebook trial. With the explicit source variables and jobs/env-file isolation:

```sh
pnpm exec tsx tests/dated-writer/browser-fixture.ts prepare
# Retain the printed synthetic repository and baseline. Set the three serving
# values above to that repository and Journal, then:
LOR_AGENT_TOKEN=synthetic-token pnpm exec tsx tests/dated-writer/browser-fixture.ts serve
```

The fixture binds only `127.0.0.1:3979`, uses the existing schema without
migrations, and freezes dependency discovery in a checkout-specific temporary Vite cache
so disabled HMR cannot change React's URL during hydration. Visit
`/review?week=2020-12-28`, `/notes?slug=days%2F2026-12-01`, and
`/?date=2026-12-01`. Drive real keyboard and button input. From the preview's
JavaScript evaluator import `/tests/dated-writer/browser-checks.mjs`:

1. On a missing Review week call `installReplyLoss()`, type and save the first
   draft. After its synthetic dropped reply, type a second draft and retry.
   `checkReviewRetry(secondDraft)` asserts identical original request bytes,
   base and ID and exact later textarea text. `checkEarlierDraftSaved(secondDraft)`
   requires the explicit earlier-draft notice and an enabled Save button, so the
   receipt cannot imply that later typing was saved. Save again and check one page,
   its UI amend history, and the second body through GET `/pages/<week>`.
2. Publish a competing API edit after typing another Review draft. Refresh
   focus, save, and check the stale refusal. Compare the current note, choose
   the new base and save; `checkWeekDraft(draft)` asserts exact preservation.
   Also reproduce the reverted-draft case: start at v1, publish v2 elsewhere,
   get a stale refusal, compare, then restore the textarea to the original v1
   bytes before choosing the v2 base. `checkComparisonDraft(v1Body)` checks
   the draft stays dirty and focus returns to it. Dispatch focus and check
   the same bytes remain, then save them against v2.
   On another missing week, type an incorrect draft, disconnect storage, save
   and observe a known refusal. Type the corrected draft, reconnect, save and
   assert GET returns the corrected bytes on the first successful save.
   Repeat with a missing published file (`file-draft`), a non-regular file
   destination (`file-unverified`), and a file session refusal. Explicit server
   refusals release the old attempt; transport losses
   and `publication-pending` alone preserve it.
3. Open the day in Notes. Start its file session, save an external file draft,
   and type a browser draft. Focus and save must refuse without changing
   either draft. Disconnect the disposable repository, focus, and type a
   second browser edit. `checkNotesDraft(text, true)` checks CodeMirror's actual
   document bytes, rather than its decorated DOM text. Check saved file bytes
   independently. Review's `checkWeekUnavailable(text)` also preserves its
   textarea while disabling Save. The past Today route reports unavailable;
   a synthetic current brief and unrelated page still work. Freshly open ordinary
   Notes and brief URLs while disconnected, including an old ordinary version;
   edit and save the ordinary note. `checkScopedNotes(slug)` requires an explicit
   dated outage without a missing-page/empty-vault claim. Check the index,
   `view=graph` (`checkScopedNotes(slug, true)`), history and backlinks omit the
   dated subset. After a mounted dated editor becomes unavailable, its draft
   stays mounted while cached dated index/history/graph/connection rows disappear.
   In a separate trial, open a clean dated page, disconnect storage and focus the
   window. Its existing editor should remain visible. Choose Graph, wait for the
   editor to unmount and go back to Pages for the same slug while still offline.
   Run `checkUnavailableReturn(slug)`. No cached copy should reopen. Reconnect
   and focus to read the current version again.
   A fresh dated URL must report unavailable without claiming it is missing.
4. Reconnect, inspect/import the external draft with the explicit digest/base
   and operation ID, then reread Notes in place. Compare any overlapping edits
   before choosing. Check both texts survive in the saved body and history.
   Open the imported retained version and its history; both say **the file
   editor**. A fresh file session/refused save names `lor-journal review`
   with the actual relative slug and no absolute path.

Keep outputs private or synthetic. Stop the fixture and close its preview tabs
before another suite clears these databases. Use only the separately allocated
`life_on_rails_test` database for `pnpm test:db` and ordinary verify-lor browser
flows; that database may be reset and migrated.

### Production bundle gate

The development trials do not replace a production build. Build on boat from
the submitted tree, with the normal project lockfile. Retain the whole `dist/`
output and normal runtime assets. Vite must bundle the lazy
`src/server/memory/datedServing.ts` dependency and its imports from
`scripts/{dated-writer,dated-contract,dated-files,page-writer-core,page-archive,writer-git}.ts`.
There is no arbitrary adapter import in serving configuration.

On an isolated copy, start `scripts/serve.mjs` with the same synthetic database,
`LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1`, loopback bind and an unused test port;
clear owner, Cloudflare, LAN backup, TRMNL, channel and Notebook settings. Set
only synthetic token and explicit dated settings. Check `/health`, API first
create/read/update/history, Today, Review and Notes, their JS/CSS assets, the
missing-token 401, unavailable storage, and ordinary mode after reversal.
Repeat without the dated settings on the active synthetic database to prove
refusal. Repeat with wrong/partial dated settings and an explicit disposable
`DATABASE_URL`: startup must complete, ordinary API/Notes/brief reads and edits
must work, dated reads/writes must refuse, and Notes must exclude stale dates
from index, graph, history and backlinks. Run the Review refusal/corrected-draft,
reverted comparison base and lost-reply/newer-typing cases above in the bundle.

A missing explicit `DATABASE_URL` must never open a dated writer. Test that case
only with the isolated module replacements in `tests/dated-writer/boot.test.ts`;
never unset it on an executable fixture or production bundle, since the ordinary
configuration default names the live database. The mock proves boot remains
available with wrong/partial settings and never constructs a dated pool. Keep
the production database allowlist and launcher guards intact.
Do not serve a production bundle against owner configuration or data.
Record build commit and commands separately before adoption; a final build
must include any later UI fixes as well as the writer wiring.
