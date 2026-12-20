# Keeping a note with the right subject

A person changes their name and later merges two contacts. An old
project is archived. A second project with no operational history is
deleted. Each has a note that may already be editable in Git. The
note's author, versions and unfinished disk edits have to survive
these operations. A worker should still see exactly the notes for its
task, even when a restore changes database and repository locations.

## Questions

1. Which facts about a subject should follow the original review into
   Git? Which can change independently of the text? Distinguish a rename
   or contact sync from a different person with the same name or a
   restored UUID pointing to another kind of subject.
2. Can an ordinary entity merge keep its existing transfer and detach
   behavior without losing a concurrent edit? What should happen to
   task context, project cards and other readers during an outage?
3. How can a matched restore or reversal prove which binding is current
   without replaying an old one? What, if anything, can a Git-only
   rebuild safely infer? Include existing backups and a later SQL edit.
4. Can the installed publisher handle this without a second owner for
   the same note? Compare the smallest useful cut with a dedicated
   publisher and a read-only export. Preserve other workflows and the
   current role.

Start with the [prior recovery controls](../../../docs/remaining-wiki-recovery.md)
and [reviewed admission](../lor-ovu6/decisions.md). Use fictional
examples throughout.

## Operations and reader options

Keep the original page ID, slug, title, text, retained versions and
non-digest status with a reviewed claim about the original subject.
Include the table, UUID and kind. [The archive](../../../scripts/page-archive.ts)
stores both UUID columns and rejects a dual binding. The
[restore controls](../../../docs/remaining-wiki-recovery.md) reject a
UUID found only in the wrong table but accept the wrong kind in the
correct one. Two people named Mira Vale can also be different people.

Keep current names, aliases, identifiers, contact details, waiting tasks
and project state in SQL. [Contact sync](../../../src/server/google/contactsSync.ts)
already allows renames. A permanent pin to the original UUID would
prevent [a merge](../../../src/server/memory/entities.ts) from removing
a duplicate.

When the duplicate alone has a page, transfer that link. When both
have one, detach the duplicate's page and keep its text. A merge cannot
consume an unpublished edit or create a version. Preserve the usual
[concurrency checks](../../../src/server/memory/pages.ts) on text.
[Archiving](../../../src/server/intents.ts) retains the link. Deleting
a project without history clears it. Opposite orders for locking the
subjects and the pages could deadlock. Decide the order before adding
another writer.

[Task context and project cards](../../../src/server/graph.ts) currently
query page bodies directly. If they keep doing so, a worker could see
an old project description when [Notes](../../../src/server/memory/notes.ts)
has withheld the page. Withhold unavailable text and links consistently
while keeping operational names, tasks and [People](../../../src/server/people.ts)
visible. Another option is to refuse a requested task context if a
required note is unavailable. Never silently give a worker an incomplete
set of instructions.

## Publication and recovery options

Extend the installed topic publisher for text and history. Reuse its ref,
sessions, receipts and group reversal. SQL owns current links. A dedicated
publisher permits independent reversal but adds guards, locking and backup
coordination. A read-only export cannot accept file edits. Leave the journal,
unrelated SQL notes, digest and `agent` unchanged.

[Admission](../../../scripts/topic-admission.ts) rejects bindings.
[PageWriter](../../../scripts/page-writer-core.ts) guards whole rows and
compares full snapshots, though its conflict update already preserves links.
Pin the original subject separately in a versioned admission for reviewed,
non-digest notes. Only for those members, normalize both links to null when
publishing and comparing snapshots. On every active read or reconciliation, check
links against a guarded SQL record keyed by installation, admission and page.
Under the topic lock, verified transfers and detachments must check the
expected revision and advance it atomically with the link, leaving text
and versions untouched.

Stop a save after the ref moves but before SQL commits.
[Merge](../../../src/server/memory/entities.ts) Alder into Birch, who already
has a note. Reconcile twice. Expect one save, Alder’s note detached and
unrelated drafts intact. Pre-merge SQL can match the same Git ref while
still linking Alder.

Pin binding revisions, identities and explicit detachments from the dump
snapshot in a new [matched backup](../../../scripts/page-backup.ts). Before
relocation compare that evidence with restored links and operational rows.
[A UUID only in the wrong table](../../../docs/remaining-wiki-recovery.md)
fails the foreign key. The wrong kind in the right table passes. Verify
[ancestry, active projection and files](../../../scripts/page-backup-history.ts)
before serving or replaying text. Refuse discrepancies. Older sets prove
only their capture time. Preserve dated format 1, matched v1 and planned v2
without inferring subject enrollment.

Pending admission blocks reversal and capture. Resume only the exact approval.
Reconcile, verify bindings, close sessions and resolve drafts before reversal.
Restore inactive history without overwriting later SQL edits or links. Git
alone cannot distinguish transfer from detachment. Refuse group rebuild before
writing if subject admissions exist. Allow isolated text and history extraction.

## Decisions

### Keep mutable links in SQL

Admit selected existing pages to the installed topic publisher. Give
them the same `authored/<slug>.md` paths and review commands as other
additions. Use one ref and one reversal boundary. A separate publisher
would make two guards compete for one page. An export cannot accept
edits. Permanently fixing a live link in Git would block a merge or
revive an obsolete relationship after recovery.

Keep the [existing selection](../lor-ovu6/decisions.md) for unbound
notes intact. The new, separate selection requires an ID, slug, purpose
`subject-note` and expected subject for each page. One subject per page.
Limit this first group to an entity of kind person or org, or an intent
of type project. Keep exact paths, exclusions, subject-table checks,
non-digest eligibility and all reserved families. Refuse an unbound
page, an ambiguous row, a changed subject, or a duplicate subject within
a selection. Never infer ownership from a prefix.

For an approved subject, preserve:

- Original installation UUID and origin database identity, page ID
  and slug, subject table, UUID, kind and the subject's exact creation
  instant in UTC at microsecond precision. Require the real subject
  row before reservation. Do not use a JavaScript Date for this pin.
- The name or title as review evidence. Recheck the displayed label
  before reserving. After reservation a contact sync or normal rename
  may change the label without breaking identity. Never infer a merge
  from a matching name, email address or external contact ID.
- Full reviewed page snapshot, including the original non-null link,
  digest flag, retained versions, provenance and timestamps. This
  belongs to the immutable approval. An old approval cannot decide
  the current link.

A newly created row with the same UUID but a different creation time is
a different subject. This detects replacement, wrong kind and partial
restores. An administrator who can forge every witness, or repurpose a
row in place without changing any identity field, is outside the trust
boundary. A coherent old backup proves only its own snapshot.

### Admit text on the existing history

Use a distinct `lor-subject-admission-1` approval in the existing marked
membership transition. Bind the operation ID, identity, immutable
review, path observations, prior membership, current subject revision
and parent. Revalidate in the reservation transaction. Inspect and
compare under the existing drain requirement. Take the topic advisory
lock before dated, then subject rows in stable table and UUID order,
then page and version locks. Review real query paths for lock inversion.
Do not admit while an older transaction, editor or job is still running.

Store both live binding columns as null in the Git page projection for
these IDs only. Derive the authorized IDs from validated completions,
plus the exact candidate during approval. Check actual SQL bindings
against independent evidence **before** normalizing a snapshot. Require
all other fields and earlier pages to be exact. Apply the same rule to
ordinary edits, imports, receipts, pending publication, projection
replay, reversal and comparison during recovery. Never insert or clear
a live link as part of publishing text. Refuse a missing SQL page
rather than manufacture a link. Leave older snapshot rules strict.

Keep the existing reserve, cancel, resume and replay boundaries.
In particular, reject an altered approval or stale cancellation,
keep membership and identity guarded after reservation, and refuse
automatic completion of a pending admission. A rename after reservation
can change only the label. Record the initial binding when the child is
projected. Prior exact replays return the original result even after
further admissions, transfer, detachment or another interrupted save.
A first cancellation remains in the new SQL format with zero completed
subject additions. Later unbound admissions must keep that format and
all earlier evidence.

### Compare the same text at every boundary

Export one pure `subjectTextSnapshot` from
[the admission contracts](../../../scripts/topic-admission.ts). It takes
a snapshot, a validated set of subject identities and the expected links
for that comparison. Verify IDs, slugs and binding columns **before**
copying pages and setting only the two binding columns of those IDs to
null. No mutation of inputs. Keep the original linked snapshot inside
the immutable approval. `admissionDigest` covers that exact approval,
cancellation and transition evidence.

- For a marked child, compare added pages to the approval through
  this function using the reviewed links. Require both columns null
  in the child's Git page entries and every later Git page entry.
  Validate unchanged unbound pages exactly as before. Online
  `validateTopicTransition` and offline `verifyHistory` must agree
  without needing today's subjects to exist.
- For active SQL, first verify the current map and actual subject rows
  in the transaction. Pass those current links to the same function
  from `checkedProjection`, admission, ordinary save, import, receipts,
  reconciliation, reversal and matched restore. Compare the resulting
  text snapshot exactly with Git. Neither a conflict update nor a
  missing-row insert can supply a link. The actual SQL row and its
  current binding remain the source of views.
- After reversal compare the historical Git sequence to its frozen
  map and the later SQL inventory to the matched dump independently.
  Never normalize a later SQL row against the frozen links.

### Verify each link change in the operational transaction

Keep the original page guard on the full row. Add one narrow internal
link operation called only from [mergeEntities](../../../src/server/memory/entities.ts)
and [deleteIntent](../../../src/server/intents.ts). At the start of the
operation, serialize with the topic advisory lock, then lock and check
the subjects and their actual pages. Use the same SQL transaction
and connection, including for inspection. Preserve the normal
uninstalled path. An inactive installation must not take over or
overwrite links again.

- For the same kind of entity, transfer the source page when the kept
  subject lacks one. When both have a page, clear only the source
  binding and preserve both pages. Carry out the existing operational
  updates and observation once. Exercise enrolled, ordinary and mixed
  pairs. Do not change page wording, version, edit time or provenance.
- Archive a project with history as today. For a permitted physical
  delete, clear the reviewed page link before the foreign key can do
  so. Preserve other reasons to refuse deletion. Keep a detached page
  editable at its original slug, without automatic rebinding.
- Require verified installation and current SQL evidence under lock
  for a change to a member. Refuse pending subject changes or missing,
  stale or conflicting evidence before deleting or changing anything.
  If a current Git save is ahead, keep its publication and the
  operational transaction independent. Never read text back from the
  disk draft. A replay of the save must use the **new** link. Make no
  change to either ref during a pure merge.
- Compute the expected source identity and transaction outcome before
  deleting the old subject. Append one guarded SQL transition and
  advance the control digest in the same transaction as the page link
  and operational rows. A transfer names the verified successor.
  A detachment records why, with the retained subject and page for
  the two-page case. Verify the exact affected row count, unchanged
  non-binding columns and link after mutation. Localize any privileged
  writer setting to this statement and restore it before other work.
  Never give the calling pool or later statements an exemption.
  Refuse an arbitrary reassignment, text update, digest change or
  direct linked deletion through ordinary SQL.

For a detached result the evidence includes the source subject and a
null current subject. A two-page merge also names the kept subject and
its page, which need not be enrolled. Check those at the time of the
operation. They may themselves change later. A merge or delete that
does not change a member binding does not append a transition.

### Decide whether an operation may change a link

The shared SQL check receives the expected local database URL with
the caller's pool registration. Use boot settings for the application
pool, explicit settings for a caller-owned pool. Do not adopt a URL
from the rows being checked. Use [checkConnection](../../../scripts/page-archive.ts)
on the actual transaction. On PostgreSQL 18 its independent socket
probe can verify that backend without borrowing another pool slot.
Check the current database fingerprint, installation ID, original
database and approval lineage against the validated control and
admission record. A relocated copy retains its verified origin.
If that evidence or the trusted locator is missing, refuse a member
transition. No Git, marker or working file is needed to commit a
pure link change.

Acquire the topic lock before subject or page locks for any operation
that can change a binding. Inspect both sides under lock. No subject
pages, no installation, a verified earlier format, or positively
excluded pages need no subject transition. Preserve ordinary operations
on proved nonmembers even when disk is unavailable. Never infer
nonmembership from an absent row. If an affected page could be enrolled,
check SQL inventory, surviving claims by ID and slug, map and guards
before changing anything. A missing member or damaged evidence must
not route a possible member to the ordinary path.

Any pending admission, including an unbound one, blocks a member
transition. A pending ordinary edit does not. If a required transition
cannot be validated or recorded, refuse the entire merge or delete.
Never fall through to `ON DELETE SET NULL`. Recheck database constraints
and the actual deletion in the same transaction. Preserve the existing
merge observation for recovery, including the original page reference.
Do not expose it through a public result while the page is withheld.

### Evidence and compatibility

Keep SQL controls 2 and 3 and their original validators. At the first
subject reservation, upgrade atomically from either verified format to
SQL control 4 with a strict constraint, existing disk marker and file
state format 2, and singleton admission row format 2. Preserve the
original enrollment pin, all earlier approvals and cancellations, both
exclusions and all receipts. Use the existing admission digest over
the complete evidence. Share validation between online reads, status,
recovery, serving discovery, guards, helper and backup.

Include an ordered list of link changes. Bind each to the installation,
original completed approval, page ID, exact previous and resulting
identity or explicit detachment and the next contiguous revision.
Derive the current map by replay from the approved subjects. Reject
cycles, impossible kinds, forks, gaps, duplicate targets, reuse after
detachment or changes to a cancelled or still reserved page. Check
the current map against page IDs, slugs, real SQL subject rows and
uniqueness while active. Historical subjects can legitimately have
disappeared. Guard verification and repair must recognize format 4
without blessing inconsistent metadata.

Capture format 4 only in a matched `lor-page-backup-3` set. Retain
dated-only restores and both earlier matched formats. Use the same
database snapshot for links, independent approval evidence, operational
rows, full SQL inventory and text projection. Prove the stored origins,
current revision and link identities after restoring and **before**
rebinding local installation locations. Preserve admission history
through a prepared ordinary edit. A pending admission blocks backup
and reversal. On reversal verify the last active map and move the
group together. Keep the archived record frozen. Subsequent SQL edits
and new bindings are authoritative. An inactive restore verifies the
archived evidence and the later SQL snapshot separately.

A Git-only rebuild cannot prove the latest binding. Refuse it before any
writes when a subject admission is present. A text-only export cannot
authorize writing subjects into an operational database. A cancelled
first addition leaves no Git child. Only a matched set can recover
that cancellation, as with the preceding format.

### Select readers from verified membership

Treat a subject slug as a possible member even if its row currently
has a link. Remove the prior bound-row exception where a subject
installation is possible. A missing membership row or an empty cache
proves nothing. Keep the separate treatment of excluded roots, reserved
families, positively excluded digest rows and the journal. Under a
single missing setting or marker, let intact SQL evidence identify
unselected siblings. Withhold possible members on contradictory or
missing evidence. Use the same locks and transaction for selection
and omission. Preserve existing mixed Notes behavior and draft recovery.
Confirm a detached page stays with its publisher.

Audit all SQL projections and direct joins. Cover [task context,
intent detail and project cards](../../../src/server/graph.ts),
[People](../../../src/server/people.ts), entity lookups, Notes, search,
recent pages, changes, API, CLI, helper, roles and journal surfaces.
Do not return an unavailable note's text, slug, excerpt, path, link,
version or title derived from the note. Keep operational cards and
directory facts available. Preserve any existing opaque reference to
an intent or person in the operational result. Never read stale
attachment text for an assistant.

A task's page selection remains `agent`, the task's own page, the
pages bound to its direct parents of any type and its waiting entity.
If a required page is unavailable or that selection cannot be
established, refuse the requested task context with an actionable
error. [The worker](../../../runner/work.sh) requests that context
after launch. Keep the launch contract and standing role intact. Keep
unrelated tasks available. Names, prefixes, transitive parents and
digest flags must not expand task selection.

### Prevent indirect disclosure

Use `possibleTopicMember` for the original and expanded candidate set.
A proven format 2 or 3 keeps the existing non-topic bound-row exception.
For format 4 or an uncertain format, every `validAdditionSlug` can be
a subject note. Match any live or surviving claim by page ID **or**
slug, including after detachment. If inventory is unprovable, withhold
all candidates, including bound rows and absent targets. Only a proved
digest exclusion without a claim remains available within that set.
A missing schema with configured storage or newer visible Git history
cannot establish the older format. A real `lor context --task <id> --md`
must refuse before emitting Markdown when its selection is uncertain.

Check a requested `entityId` or `intentId` in
[page creation](../../../src/server/memory/pages.ts) regardless of the
new slug, including an excluded root. Under the same transaction
verify the subject's existing page before emitting a duplicate result.
An unavailable or ambiguous target gets a fixed refusal with no
`detail.existing`, slug, SQL or path. Cover racing unique violations,
API and CLI. Ordinary creation still works and enrolls nothing.

In `upsertEntity`, `updateEntity` and `mergeEntities`, take any publisher
locks at the outer operation boundary. Supply the verified omission
scope to `viewOf` and filter `detached_page` as well. Never acquire that
lock from a row-locked formatter. A bare transaction cannot prove page
visibility. Keep operational writes available by omitting an uncertain
page reference. Test nested transactions, contact sync and held row
locks. Do not replay a committed operation to refresh its answer.

Check [the person hub](../../../src/server/functions/memory.ts) in one
verified read across the entity, page, waiting tasks and directory data.
A transfer between queries must not combine two identities. Preserve
the operational `important` filter and counts using internal presence
before redacting the link. Exercise page-only importance, device and
[context people lists](../../../src/server/memory/peopleSection.ts),
[Next](../../../src/server/nextAction.ts), [History](../../../src/server/history.ts)
and [Review](../../../src/server/review.ts) card previews. Test both
direct calls and the containing requests on a saturated pool.

### Integration

Keep the explicit subject operation inaccessible outside isolated
tests until its operational, reader and recovery paths all work.
Refuse intermediate format 4 traces on all affected paths, including
jobs-off callers, partial settings, startup, backup and cached
coordinators. No intermediate release should run on a subject
installation. Replace each temporary refusal with its final behavior
and prove this on an assembled production build. Use distinct fixtures
for both database-only history and real process interruptions.
