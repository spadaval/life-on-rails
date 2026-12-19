# Enroll dated pages without losing the previous writer

`scripts/dated-writer.ts` exposes the operator path for valid
`days/YYYY-MM-DD` and `weeks/YYYY-wWW`. It shares `page-writer-core.ts` with
`TopicWriter`, calls the real create/update transactions in `pages.ts`,
and publishes to `refs/lor/dated-pages`. Normal installs load none of this.
There are no serving routes, startup DDL, settings defaults or automatic
enrollment on boot. The topic interface remains at `scripts/topic-writer.ts`.

The file step is mandatory. `lor-dwp5` must supply and verify the real vault
adapter before serving integration in `lor-sknk`. The durable disposable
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
`LOR_ENV_FILE=/dev/null` and `LOR_NO_JOBS=1`. Run `pnpm test:dated-writer`.
No migrations run; the suite clears page rows and its dedicated schemas.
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

Power-loss durability of the eventual real file adapter, preservation of raced
ordinary editor files, backup bundles/files and client/browser activation remain
for `lor-dwp5` and `lor-sknk`. These measurements cover process loss, not a
power-cut filesystem test or an unbounded history. Cached manifests/snapshots
consume memory proportional to retained Git history. No live vault, settings,
service, database, deployment or outbound send was used in this rehearsal.
