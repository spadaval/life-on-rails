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

Make a fresh private local archive. Never borrow a working index, checkout
or unrelated Git configuration from the caller. Build the complete
snapshot before advertising a ref. An existing destination belongs to
someone else. Refuse collisions and concurrent publication. A failed
transfer must not turn into a usable partial archive. Keep page content
and private locations out of logs.

Read an immutable commit for comparison. A draft in a working directory
does not count as a saved change. Keep the initial commit available as
the trusted baseline for detecting changes to the later Markdown and for
checking the recovery target before applying them.

## How can we switch writers safely?

Use a consistent read-only snapshot and compare it with a disposable
restore. Recover the retained history and rehearse an ordinary later Git
edit in an isolated database. Check the target still matches the snapshot
before accepting a delta. If both sides moved, stop with both preserved.
An archive cannot grant access or activate an assistant role.

An eventual switch has to drain existing writers, reconcile the final
changes, verify the target and enable exactly one writer. Keep the old
copy and repeat backup and restore after switching. Routing a client or
removing the old writer is a separate decision.
