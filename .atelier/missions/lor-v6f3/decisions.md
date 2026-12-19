# Taking authored pages into Git

## What has to round-trip?

Keep a plain Markdown file per current slug. Keep the exact versions and
their metadata in the same Git snapshot. A small machine-readable sidecar
can store the original identifiers, subjects, digest flag, timestamps,
version numbers, titles, provenance and older bodies. Preserve bytes,
including line endings, footnotes and wiki links. Do not duplicate a
current body as a second editable source. The search vector is derived.

The [editor](../../../src/server/memory/pages.ts) can amend and renumber
the head. Replaying every edit through the page API would fill gaps.
Keep the actual integers and PostgreSQL timestamp precision. A commit
timestamp cannot preserve microseconds. Reconstructing a fictional
commit per historical write would also conflate the LoR writer with the
person doing the export. Leave Git history for changes after the snapshot.

## How do we isolate Git writes?

Use a fresh private bare repository with one ordinary Markdown file at
each slug path in its tree. Reject empty path components, collisions and
other unrepresentable slugs before publishing. Keep the earliest trusted
commit ID outside the archive. A working directory can be checked out
separately for editing. A linked worktree would still share Git settings
and refs. Never borrow a working index, checkout
or unrelated Git configuration from the caller. Build the complete
snapshot before advertising a ref. An existing destination belongs to
someone else. Refuse collisions and concurrent publication. A failed
transfer must not turn into a usable partial archive. Keep page content
and private locations out of logs. Use an exclusive destination, clean Git
environment and plumbing without hooks or filters. A single guarded ref
update publishes the complete snapshot. Never replace an existing archive.

Read an immutable commit for comparison. A draft in a working directory
does not count as a saved change. Keep the initial commit available as
the trusted baseline for detecting changes to the later Markdown and for
checking the recovery target before applying them.

## How can we switch writers safely?

Read every page and version in one read-only, repeatable read transaction.
This includes generated and unknown groups. The inventory is a recovery
boundary. It does not select a future writer or activate any page. Prove
that a concurrent edit between reads leaves a consistent old snapshot.

Take explicit local socket database settings for the archive commands.
Reject missing, ambiguous or unsupported options. Do not load the app pool,
the env file or the serving default. Verify the actual target database and
socket before writing. Require a separate, named test database ending in
`_test`, distinct from the source. Provision it independently, for example
in a disposable PostgreSQL cluster. The installed app role need not create
databases. Migrate it and prepare subjects separately. Seeded page rows
are a conflict. Clear only the disposable fixture's page tables as an
explicit test setup step outside the recovery command.

Restore a pinned snapshot only into empty page tables. For a later edit,
pin both the trusted snapshot and a descendant commit. Accept changes
only to bodies of existing Markdown files. Reject changes to metadata,
structure, adds, deletes and renames. A local draft is untouched and
excluded. Never infer approval from Git content. Append a distinct
version for each changed page with the original title, a recovery time,
the Git revision in the note and an explicit import provenance. Do not
run UI amendment or interpret a Git ID as a thread. Preserve every
original row. Lock and compare the target in the same transaction as
the write. Validate the result before commit. Recover the retained history and rehearse an ordinary later Git
edit in an isolated database. Check the target still matches the snapshot
before accepting a delta. If both sides moved, stop with both preserved.
An archive cannot grant access or activate an assistant role.

An eventual switch has to drain existing writers, reconcile the final
changes, verify the target and enable exactly one writer. Keep the old
copy and repeat backup and restore after switching. Routing a client or
removing the old writer is a separate decision.
