# An existing topic can move without moving a journal

The owner wants authored pages in Git. A dated installation already
owns one group. The rehearsal in [lor-kpru](../lor-kpru/mission.md#result)
proved that a reader can reconcile two groups together. It did not
provide an operator with a second installation. Keep the journal's
existing paths, ref, helper, backup history and edits safe throughout.

## Questions

1. Extend the existing publisher or install a second one. Which identities,
   markers and guards are required to keep existing installations safe?
2. Which topic paths and memberships can we support without silently
   adopting a new page or importing a draft? How should an editor see
   a conflict and publish a deliberate change?
3. How can a configured, misconfigured or older client tell which SQL
   results are safe? Include omissions from derived reads and recovery
   after losing access to only one store.
4. How do we capture, verify, restore and reverse the latest topic edits
   without cutting across a journal write or losing a saved editor draft?

## Installation and restore options

Prefer an installable `TopicWriter` beside `DatedWriter`. One expanded publisher shares serialization and capture, but needs compatible membership/manifest changes and topic-only reversal; today's `reverse()` releases its whole group.

Two publishers preserve `refs/lor/dated-pages`, `.git/lor-dated-writer.json`, `.git/lor-dated-files` and `lor-journal`. Use `refs/lor/topic-pages` with a versioned topic marker, pinned baseline, frozen membership, persistent control/guards and separate file recovery state. Two `DatedWriter` instances would collide on their singleton control, ref, marker and adapter state.

Same-checkout support needs explicit changes: `mixedTrial` requires distinct repositories, and topic enrollment rejects existing `refs/lor/` refs. Verify disjoint canonical file destinations; preserve HEAD/index. Separate private trees can each contain `.lor/manifest.json`. Validate all four `lor_topic_*` and four `lor_dated_*` triggers on `page`/`page_version`. Mixed reads, installation and matched capture must acquire `(190027,1)` then `(190027,2)` before table locks. SQL locks cannot stop external editors; quiesce them for guaranteed capture.

Extend `backup-postgres.sh` beyond dated-only artifacts: verify one SQL snapshot with both refs/candidates, markers, histories, receipts, files, sessions and saved drafts. Discover active/inactive SQL ownership first. Missing settings must refuse without rotation or SQL-only success after activation **or reversal**. Retain inactive topic control and matching backup settings; reversed topics serve newer SQL without reconciling frozen Git.

Discriminating test: same checkout, saved journal draft/session, topic ref ahead of SQL, concurrent journal save and scheduled capture. Restore without sources, compare both groups, reverse topics, reject stale handles, then save both groups. Repeat the scheduled command without settings before and after reversal; require refusal and unchanged prior backups.

Sources: [publisher](../../../scripts/page-writer-core.ts), [scheduled backup](../../../scripts/backup-postgres.ts), [recovery evidence](../../../docs/mixed-page-writer.md#matched-recovery-trial).

## Editor and serving options

For one topic draft on `topics/airship`, blocking browser saves while an external file differs avoids silent adoption, whereas auto-merging disk bytes in Notes risks publishing unfinished edits. Refusal stalls web autosave until explicit import, so the mounted editor must preserve its draft and separate topic guidance from `lor-journal`.

For edit destinations, matching a `topics/` prefix like `datedDestination` mislabels SQL-owned pages such as `topics/scratch` as Markdown originals and invites untracked edits. Returning a relative path like `Wiki/topics/airship.md` only from verified active membership prevents false labels, though views must drop that hint when verification fails.

At normal startup with partial or lost topic settings, failing boot protects freshness but breaks `days/2026-12-01` and `notes/control`. Booting degraded while checking active control and member tables on unconfigured reads keeps the journal working, but requires replacing dated-only fallbacks that expose stale topics.

When a client later reopens `topics/airship` during an outage, refusing remounts after navigation prevents stale edits and accidental recreation but sacrifices offline reading, whereas reopening a cached copy or local draft risks unverified writes.

As a discriminating check, boot with partial topic settings and separately disconnect topics after leaving `topics/airship`: both runs must keep `days/2026-12-01` and `notes/control` editable while reopening `topics/airship` omits stale SQL and destinations, refuses recreation, and preserves an unimported disk draft.

## Decisions

### Keep the two histories independent

Use the ordering and single-pool routing proved by
[the trial](../../../docs/mixed-page-writer.md). Generalize the publisher
and file adapter where their invariants match. A combined history would
force a journal format migration and complicate topic-only reversal.
Keep the current dated control, marker, guards, commands and old backups
readable without conversion. The trial still requires a disposable
database and marker. A trial repository is never an installation.

An installed topic group uses `refs/lor/topic-pages`, a dedicated
`.git/lor-topic-writer.json` marker and `.git/lor-topic-files` state,
plus `lor_topic_writer` control and member tables. Give the production
manifest an unambiguous version and bind it to its installation. Refuse
trial controls, mismatched database or checkout identity, changed
membership, moved or substituted paths, missing guards, or a ref outside
the marker's recorded candidates. Use the existing local Unix-socket
connection checks. No default database or repository in the operator.
Verify inspect's exact eligible ID and slug list and content/history pin
again under the locks with separate confirmation. Only an operator may
install guards. Do not grant access just because a marker exists.

The first supported deployment has a verified active journal in the
same regular Linux checkout. Use distinct, non-overlapping relative
prefixes. A working file is `<prefix>/<slug>.md`. Support nested
`topics/` paths within the archive's portable bounds. Reject unsafe
paths, aliases, tracked destinations and conflicting files before
adoption. Require Git exclusion for this private subtree and document
how to maintain it locally on restore. Never alter the user's index,
branch, remotes, other refs or unrelated files. A missing destination
can be created and a byte-identical regular file reused. Recheck identity
and bytes across installation. Do not erase a saved edit during recovery.

### Make saving a deliberate choice

Freeze all eligible unbound, non-digest topics at activation. Do not
silently skip unsupported members. Keep later creates and every other
group on their previous path. Detect accidental rebinding or digest
changes. A Markdown file is the exact body, including line endings.
Titles and provenance remain in history. A plain editor save makes a
draft. Published readers retain the previous verified head. A competing
app or agent update must refuse without destroying either edit.
Show the relative destination only at a verified, enrolled head. Explain
how to check and import the draft with `lor-topic`. Review must bind
slug, installed identity, base version and observed file digest. Editing
the file after review invalidates the import. Repeating the same import
after losing its reply returns its receipt, without a second version.
Keep the journal helper and its sessions independent.

### Choose the readable groups before returning any text

Configure the installed group explicitly with `LOR_TOPIC_MODE=git`,
`LOR_TOPIC_REPOSITORY` and `LOR_TOPIC_PREFIX`. Never activate from
startup. Inspect SQL ownership even if settings disappear. Detect the
two groups independently before serving page requests, including direct
handlers and jobs-off processes. Do not let a registered dated writer
bypass this check. A healthy group can open while the other cannot.
If membership itself cannot be verified, exclude the entire affected
namespace. Never interpret an unavailable group as an empty one.
Absence of both settings and every trace of installation is
indistinguishable from a new SQL database. Keep destructive owner changes
and raw SQL outside the guarantee. Drain old readers before activation.
Triggers protect against old writes but cannot fix an old binary's reads.

Use one registration per pool. Mixed reads take advisory transaction
locks (190027, 1) then (190027, 2) before any page table access, verify
both controls, guards, storage and histories, repair both in the same
transaction and clear each writing override before switching groups or
calling the reader. Exact reads need only their verified group. Keep
ordinary SQL and new topics usable when membership is known. Preserve
the [scoped Notes fallback](../../../src/server/memory/notes.ts).
Omit unavailable rows and every derived view about them. Other mixed
readers must refuse when unable to return a verified result. Keep the
mounted editor's unsaved bytes during a refusal. Navigation or opening
a numbered version cannot resurrect a stale head.

### Capture and reverse under the same ownership rules

Discover both installations even if inactive. Acquire both advisory
locks before table locks and export one SQL snapshot. Capture each
publisher's recoverable Git history, pending candidates, controls,
markers, file state, sessions, saved drafts and recovery copies. Include
ownership, inventory and hashes in the complete set. A changed or
unverifiable input cannot rotate the last good set. Restore to a fresh
private destination with the source unavailable, verify all identities
and install local path protection before serving. Reconcile pending
publications with their receipts. Never assume a database dump alone
can replace an installed group.

Drain readers and writers for adoption, reversal or relocation. Reconcile
before reversal and refuse unresolved file edits or open sessions.
Return the latest topic rows to SQL. Preserve the inactive control and
backup settings, reject stale handles and reopen the journal independently.
A later SQL edit must survive backup and restore without frozen topic
history overwriting it. No automatic reactivation. A re-enrollment policy
is a separate decision.

### Installation and serving boundaries

Use one canonical checkout and the same real Git directory for both
publishers. At inspection and activation compare the topic repository
against the journal control under both locks, with both connected and
the dated identity, guards, marker, files and ref verified. Refuse another
repository, a trial marker or schema, or any nested Git directory along
the selected paths. Never remove the dated ref to make a preflight pass.
Only the production variant may use this same-checkout layout. Both the
working path and the topic manifest's Git body path are exactly
`<topic prefix>/<slug>.md`. Preserve the branch and index throughout.
The operator confirms the full eligible inventory returned by inspect.
A subset, duplicate, changed binding or content change invalidates it.

Require a literal anchored `/<topic prefix>/topics/` line in the normal
local `.git/info/exclude`. Validate it with system, global and inherited
Git overrides disabled. Require an empty index selection for that subtree
and effective Git ignores for the directory and each destination. A
tracked ignore file alone is insufficient. Verify at adoption, open,
reconciliation, import, publication, backup and restore. Restrict changes
to explicit operator setup and fresh restore. Preserve every existing
rule and protect both prefixes before placing files in a fresh vault.
Missing protection blocks the affected publisher. These safeguards do
not protect against deliberate forced staging by the owner.

An exact topic operation after activation verifies only the topic
installation. It never opens the journal. Apply the reciprocal rule to
the journal. A mixed read or scheduled capture verifies both. For a
one-sided outage in the shared checkout, move only that publisher's
marker to an isolated location, then put the same bytes back. Remove
both markers to exercise a dual outage. Test lost settings separately
in new processes. A missing common checkout disables both.

### Settings after a switch

Both services consume the same environment. Keep the verified active
dated settings. The following table uses the topic mode, repository and
prefix together. A matching pair is the exact canonical vault and prefix
recorded in the control. A partial pair or contradictory mode is invalid.

| Topic control | Topic settings | Page service | Scheduled command |
| --- | --- | --- | --- |
| Absent, no installation traces | All unset | Ordinary SQL topics | Existing backup policy |
| Active | `git`, matching pair | Verify and use Git | Require both histories |
| Active | Anything else | Topics unavailable | Refuse |
| Inactive | `off`, matching pair | SQL topics, no Git publisher | Require the inactive history too |
| Inactive | All unset | SQL topics after checking inactive control | Refuse |
| Any other combination or damaged control | Any | Affected scope unavailable | Refuse |

On reversal stop the users of this environment, set `LOR_TOPIC_MODE=off`
and keep both location values. On restore, verify the saved control,
marker, ref and prior paths first. Rebind the restored database's active
and inactive controls together to the fresh vault with the same prefixes
before startup. Never change a source control or infer an installation
from configuration. Do not let trial schemas qualify as production.

### Recovery and intermediate releases

The installation item must block a stale mixed or topic read on the
normal app path until installed serving is supported. It must also make
the current scheduled command refuse a production or trial topic schema
under the correct lock order, without claiming a dated-only success
or rotating anything. The backup item replaces the production refusal
with verified matched capture. Trial refusal stays. Do not operate a live
installation using an intermediate release.

Provide `files-status` and `resolve-files` against a pinned, reviewed
observation. A post-publication race must retain the displaced draft and
support an explicit choice of contents without silently publishing them.
Test a new change between inspection and resolution. Provide explicit
`rebuild`, `restore-guards` and inactive-only `remove-guards` with
installation identity and confirmation checks. Preserve the inactive
control. Prove rebuild and repair on copies. A partial restore never
grants ownership to the application.
