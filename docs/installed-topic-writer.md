# Install existing topics beside a journal

The installed operator publishes a frozen set of existing topics without moving
or converting the journal. Live adoption requires verified matching backups and
verified deliberate file imports. Repeat the [production exercise](installed-page-release.md)
before changing ownership. The [release report](../.atelier/items/lor-b29s/item.md#report)
records the tested revision. Application readers use one serving registration
for both groups. Installation, recovery and author commands have separate
operator checks.

The operator never loads the application's env file, chooses a default database
or repository, starts jobs, registers an app writer, or installs on startup.
Use a local PostgreSQL Unix-socket URL with an explicit name and host. Ordinary
names are accepted by `topicDatabase`; `_test` is a fixture requirement, not a
production requirement. Drain old readers and writers before adoption, reversal
or relocation. SQL triggers prevent older writes but cannot repair an older
binary's reads. Quiesce external editors for guaranteed capture or relocation.

Explicit reviewed additions use the [admission operator](topic-admission.md). It
reserves existing unbound non-digest notes, preserves the original enrollment and
history, and maps additions to `<prefix>/authored/<slug>.md`. A first reservation
or cancellation upgrades SQL control to 3 while marker and file state remain 2.
The application and installed author helper serve settled additions; the scheduled
command captures them in [matched format 2](topic-admission-backup.md). Pending
admission still refuses group access and backup. For an existing page
about a contact or project, follow the [linked note procedure](subject-notes.md).
Its first reservation upgrades SQL control to 4, keeps both disk formats at
2 and requires [matched format 3](topic-admission-backup.md#restore-a-contact-or-project-note).
The [admission release report](../.atelier/items/lor-ylym/item.md#report) records the
integrated rehearsal; it does not authorize live admission.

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
Initial enrollment saves the private directory identity before preparing the
first Git publication. A missing directory or state file after that point
halts recovery even when the SQL baseline is still empty. Restore the
original directory intact. Finish any interrupted enrollment with its
original release before upgrading. The dated format and names are unchanged.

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
installation, reconciles and clears its writing override. It returns the
verified member slugs, including any dates created by that repair. Use those
slugs to show editing paths on the first read. Run the reader in the same
transaction. Acquire neither group's lock after reading a page table.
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


## Serving and editing in Notes

[Expanded serving](topic-admission-serving.md) applies these same rules to
explicitly admitted existing notes and explains the independent inventory,
cold outage exclusions and format 3 browser fixture.

After explicit activation, set `LOR_TOPIC_MODE=git`,
`LOR_TOPIC_REPOSITORY` to the canonical checkout and `LOR_TOPIC_PREFIX` to
its recorded relative prefix. Keep the independent dated settings. Boot,
jobs-off requests and direct handlers all discover SQL ownership. Startup
never creates or repairs guards, installs ownership or imports a file draft.
Mixed readers lock topics then dates and repair both projections in one SQL
transaction. An exact topic operation opens only topics; an exact dated
operation opens only the journal.

Missing, partial, contradictory or disconnected settings make that group
unavailable. Notes keeps healthy groups and ordinary notes usable, removing
unavailable rows, links, backlinks, missing-link suggestions, graph nodes,
history and destinations. Other mixed readers refuse. Unknown membership
excludes the whole namespace. A verified missing, unenrolled topic remains
an ordinary SQL create; an unavailable topic cannot be recreated.

A dropped SQL control or member table with surviving triggers is structural
damage, distinct from missing settings or a disconnected marker. The existing
trigger can reject an unrelated save with SQLSTATE `42P01` because its metadata
table is missing. The refused transaction changes neither the ordinary page nor
its history. Healthy scoped reads remain available, but the application never
bypasses, replaces or repairs that trigger. Stop writers and recover the complete
matching SQL metadata and guards on an isolated copy, verify both groups and
ordinary writes there, then follow the operator restore procedure. A missing
member inventory cannot be reconstructed by guessing from current slugs. Preserve
the damaged source and all drafts until the verified copy is ready. Missing
settings or markers with intact SQL still permit healthy group and ordinary saves.

Notes shows a relative Markdown destination and `lor-topic review <slug>`
only at a verified enrolled head. Journal pages use `lor-journal review`.
A file save remains a draft. A competing browser save refuses and retains
its own text; review and import are deliberate operator actions. A mounted
dirty editor survives focus and refused saves. Navigation waits for its
pending save; an unresolved save keeps it mounted. Leaving a clean page and
returning during an outage cannot reopen cached text or a numbered version.
Cached destinations are removed as soon as the group becomes unavailable.

After reversal use `LOR_TOPIC_MODE=off` with both matching locations, or
leave all three settings unset for SQL serving. Newer SQL is never replaced
by the frozen topic history. A partial pair, mismatched pair or `git` mode
against inactive ownership refuses. Scheduled recovery still requires the
inactive installation's matching locations; its rules are separate.

### Synthetic serving checks and production UI inputs

With the three assigned schema-ready synthetic URLs, an empty env file,
private synthetic HOME and disabled jobs, run:

```sh
node node_modules/vitest/vitest.mjs run --config vitest.installed-page-serving.config.ts
node node_modules/typescript/bin/tsc --noEmit
```

The dedicated config validates the exact source and recovery names and
socket before loading the app. The suite runs serially with one worker.
It covers first-read reconciliation, injected rollback between repairs,
concurrent saves, per-group outages and settings, fresh-process boot and
direct handlers, partial restores, inactive settings, current destinations,
reader/API/loopback CLI receipts and draft conflicts. Launcher checks execute
the actual environment assignments with fictional operator sentinels, without
starting their services or builds.

For the integrated production browser exercise, the assigned UI owner can
run `node --import tsx tests/installed-page-serving/browser-fixture.ts` with
that same isolated environment. This explicitly resets only the assigned
source's page fixtures. Retain the printed root and start the independently
built server with its printed environment. The fixture contains two nested
topics, a journal day and an ordinary note, each at v4 with v1 history.
Nothing is automatically deleted by this fixture command.

Exercise these states on `/notes?slug=topics%2Fairship`:

- Type in CodeMirror, focus away and back, then refuse a save by moving only
  `.git/lor-topic-writer.json` within the printed disposable root. The draft
  stays mounted and the destination disappears. Restore the identical marker
  and use Try saving again. Repeat with only the dated marker, then both.
- Open the healthy day and ordinary note during each outage. Navigate away
  from a clean topic and return, including `version=1`; neither cached text
  nor a create action should appear until verification succeeds.
- Write a separate disk draft to `Wiki/topics/airship.md`. Reads retain the
  published body, browser saves refuse with the topic review command, and
  the disk bytes stay unchanged. Resolve deliberately through the operator.
- Use `tests/notes-reread.browser.mjs`'s existing delivery barriers for stale
  bases, a lost reply while typing, focus, manual retry and navigation. They
  control delivery of real responses and must not bypass the actual writer.

These source tests do not claim a production build or browser result. Those
results belong to the integrated owner exercise. Remove only the printed
fixture root after stopping its readers; keep the original installation out
of every command.
