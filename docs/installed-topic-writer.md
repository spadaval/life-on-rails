# Install existing topics beside a journal

The installed operator publishes a frozen set of existing topics without moving
or converting the journal. This is the first item of mission lor-pki9. **Do not
use this intermediate release for a live installation.** Normal application
mixed/topic reads refuse active installed topics, and the scheduled backup refuses
both production and trial topic schemas before writing or rotating anything.
Serving, matched backup/restore and author commands belong to the dependent items.

The operator never loads the application's env file, chooses a default database
or repository, starts jobs, registers an app writer, or installs on startup.
Use a local PostgreSQL Unix-socket URL with an explicit name and host. Ordinary
names are accepted by `topicDatabase`; `_test` is a fixture requirement, not a
production requirement. Drain old readers and writers before adoption, reversal
or relocation. SQL triggers prevent older writes but cannot repair an older
binary's reads. Quiesce external editors for guaranteed capture or relocation.

## Installation contract

Keep the active dated installation's settings, ref, marker, files and history.
Topics use the **same canonical regular Linux checkout and real `.git`
directory**, with a distinct, non-overlapping relative prefix such as `Wiki`
beside `Journal`. Linked worktrees, symlinked paths, hard-linked files, nested
Git directories, tracked destinations, conflicting files and trial repositories
are refused. Nested paths such as `topics/maps/harbor` are supported within the
archive's portable component and total path bounds. Unsupported eligible topics
refuse the whole enrollment.

Before setup, preserve all local `.git/info/exclude` rules and add this exact
line for prefix `Wiki`:

```gitignore
/Wiki/topics/
```

A tracked ignore file or a broader rule does not substitute for this line.
The operator also verifies an empty index selection and effective ignores for
the subtree and every destination. Checks disable inherited, global and system
Git overrides. No command stages, resets or edits the index, branch, remotes or
unrelated refs. Force-staging deliberately remains outside this protection.
An operator must recreate the local exclusion on a fresh restore before placing
private files there. Preserve the journal's own exclusions too.

SQL schema `lor_topic_writer` has a singleton version-2 control with checkout,
prefix, marker UUID, database identity, frozen enrollment pin, baseline,
projection and active flag, plus the frozen member table. All four `lor_topic_*`
triggers and the exact guard function are checked before every operation. The
journal's four guards are checked independently at adoption. Trial schema
`lor_topic_trial` and its marker cannot qualify as installed ownership.

The production marker is `.git/lor-topic-writer.json`, format 2. It binds the
installation UUID, database, checkout and real Git-directory identity, prefix,
baseline and up to two recoverable publication candidates. The manifest format
is `lor-installed-topic-writer-1`; it binds the installation and origin database.
Both Git body paths and working paths are exactly `<prefix>/<slug>.md`.
File state and retained copies are in `.git/lor-topic-files`, format 2. Its
persisted directory inventory detects substituted private paths on a fresh open.
The dated format and all its names remain unchanged.

## Typed operator API

Import `InstalledTopicWriter`, `TopicOptions`, `TopicReview`, `TOPIC_CONFIRMATION`
and `FILE_RESOLUTION` from `scripts/installed-topic-writer.ts`.

```ts
const options = { databaseUrl, repository, prefix: "Wiki" };
await InstalledTopicWriter.prepare(options, TOPIC_CONFIRMATION);
const plan = await InstalledTopicWriter.inspect(options);
// Review every {id, slug}, exact body, title, provenance and retained version.
const writer = await InstalledTopicWriter.activate(
  options, plan.members, plan.pin, TOPIC_CONFIRMATION,
);
try {
  await writer.update({ slug, base, body, title, via: "agent" }, operationId);
  await writer.ensureFresh();
  await writer.status();
} finally { await writer.close(); }
```

Inspection and adoption take advisory locks `(190027,1)` then `(190027,2)`
before page-table access. They verify the active journal and disjoint paths.
If a journal save is pending, finish it with the journal operator before
inspecting or activating topics. Neither action repairs the journal or
moves a saved draft.
Adoption checks the complete exact ordered ID/slug inventory and content/history
pin again under table locks. A subset, duplicate, changed binding or changed
history refuses. Later topic operations take only the topic lock and never open
the journal. Journal operations remain reciprocal. Removing only one marker
is a valid synthetic single-group outage; losing the shared checkout loses both.

`open(options)` resumes and reconciles an existing active installation. It never
creates ownership or restores guards. `status()` exposes members, sessions and
SQL baseline/projection. `read(callback)` holds verification through the callback.
`update(input, operationId)` uses the existing page semantics and retains exact
text, titles and provenance. An append requires an operation ID. Reusing an ID
with another request refuses; matching retries return an `already-published`
receipt. Replaying history checks every retained version. Only a new save
in the same ten-minute editor window can replace the previous editor head. `publication-pending` means Git publication
succeeded and the caller must reconcile and retry the exact request.

The trusted coordinator hooks are `topicCoreOptions(options)`,
`PageWriter.connectForCoordinator(coreOptions)` and `writer.prepareRead(tx)`.
Connect does not reconcile. A serving coordinator must acquire **all** selected
locks in topic/date order before calling either handle's `prepareRead` in its
single caller-owned transaction. That method checks the connection and complete
installation, reconciles and clears its writing override. Run the reader in that
same transaction. Acquire neither group's lock after reading a page table.
`createTopicFiles` and `captureTopicVault` expose the shared file adapter/capture;
capture alone does not verify SQL ownership or constitute a complete backup.
`writer.inspectForCapture(tx)` verifies pending topic history in an already locked
matched transaction, without completing file installation. `PageWriter.observe`
uses that hook in its own transaction. Compare `projected` with `revision`
to tell whether SQL has caught up. An inactive control remains observable
after guard removal. Its Git snapshot describes the moment of reversal.
Use the current SQL rows for any subsequent edits.

## Drafts, sessions and recovery

An editor save is an unpublished draft. Published reads keep the verified Git
head; a competing app write refuses and preserves both edits. Begin an optional
session with `writer.beginSession(slug, version, sessionId)`. Sessions are stored
in topic Git independently of journal sessions. `endSession` requires clean bytes.

`reviewFile(options, slug)` returns `TopicReview` with installation UUID, slug,
base version, observed digest and exact body. The operator refuses review
until the file state, Git head and SQL projection agree. Finish the pending
save first. Review the exact bytes before passing the result to `importReviewed(options, review, operationId)`. Import rechecks the
installation, base and file digest under the publisher lock. Changing the file
after review invalidates import. Import releases that topic's session and records
file provenance and the receipt. New topics continue to use SQL.

Publication journals its candidate before the ref changes. A fresh process
recovers marker/ref, working-file and SQL interruptions idempotently. Initial
ownership is committed before the first Git publication, so interrupted setup
can reopen without silently enrolling a changed group. An incomplete or altered
first SQL installation refuses; retain every artifact and restore the matching
control on a copy or discard an unused pre-publication setup deliberately.

Two interrupted saves can leave SQL more than one revision behind Git.
Reopen the same installation. The publisher verifies the complete history
from the SQL revision to the new head. It checks the working file against
the head's immediate parent because the last edit started from that copy.
The SQL repair includes both saves. Retry each original operation ID with
its original request to confirm its receipt.

If SQL already records the newer of two candidate revisions but Git points
to the older one, the publisher refuses the rewind. It also refuses two
candidates that are not direct neighbors. The saved file revision must
agree with the parent before the publisher advances a prepared ref. Once
the ref advances, the file revision can be the parent or the new head.
When the file revision names the head, every synchronized digest must
also match. Matching visible text alone cannot establish which receipts
belong to it. Keep the files and the Git directory for recovery on a
copy. Do not move the ref by hand.

A disk save racing file installation is retained as a private `.draft` or `.next`
copy. `filesStatus(options)` returns published/draft bytes, sessions, retained
copies, installation and an `observed` fingerprint. It works when normal open
refuses pending completion, including first enrollment before SQL has baseline or
projection pointers. That case is checked against the original enrollment pin
before any recovery observation is offered. Review all copies, then call
`resolveFiles(options, installation, observed, FILE_RESOLUTION)`. A subsequent
change invalidates that observation. Resolution only approves retaining the
observed drafts and finishing the already-published file; run `open`/`reconcile`
next. No recovery choice silently publishes a draft. To choose retained contents
instead, explicitly copy the chosen bytes into the working file, review that
new draft, and import it. Retained recovery copies remain available.

`reverse()` reconciles first and refuses open sessions, unresolved file recovery
or changed/missing working files. It releases only topics, retaining the inactive
control and history. Later SQL edits survive; stale handles and `open` refuse
inactive ownership. Stop consumers, set `LOR_TOPIC_MODE=off` and retain the exact
repository/prefix backup settings. No automatic reactivation is supported.

`restoreGuards(options, TOPIC_CONFIRMATION)` verifies control identity, pinned
history, membership and the active SQL projection before repairing both the
function and triggers. Inactive repair permits newer SQL and does not project
frozen history. `removeGuards` is inactive-only and retains the control.
`rebuild(options, baseline, TOPIC_CONFIRMATION, restore?)` restores missing topic
rows/control from a complete private copy with its existing file state. Rebuild
refuses collisions, partial files and unverified journal ownership. For a fresh
checkout/database copy, pass the explicit prior `{ databaseUrl, repository }` as
`restore`; it verifies the old marker and complete ancestry before rebinding
only the copy. Bring every enrolled working file, including each nested
directory. Rebinding refuses missing files and records the identities of the
restored directories. The installation and origin-history identity stay
unchanged. A complete restore also requires the matching database and
journal backup.

## Low-level commands and tests

Run `pnpm exec tsx scripts/topic-pages.ts <command>`. Every command requires
`--database-url`, `--repository`, and `--prefix`, without defaults. Supported
commands are `mark`, `inspect`, `activate`, `status`, `reconcile`, `update`,
`edit`, `release`, `review-file`, `import-reviewed`, `files-status`,
`resolve-files`, `reverse`, `rebuild`, `restore-guards`, and `remove-guards`.
The CLI reports missing arguments. Inventory, update request and reviewed import
are JSON files, not shell-escaped private text. The separate
[lor-topic helper](lor-topic.md) provides author review, exact acknowledgements,
claims and clean session release without activating ownership.

`pnpm test:installed-topic-writer` uses the reusable fixture in
`tests/installed-topic-writer/fixture.ts`. Its reset function accepts only checked
handles for the three named synthetic databases and the explicitly selected
Unix socket. The suite uses fresh private repositories and fake HOME directories,
process kills and exact-byte comparisons. Existing dated, trial, archive,
mixed-writer, memory and pure suites must continue to pass serially.
