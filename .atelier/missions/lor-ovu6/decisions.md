# How does an existing note join file editing without losing a version?

A fictional installation already has an editable topic, a journal session
and an unpublished Markdown draft. The operator wants to add
`projects/observatory` and `notes/walks/coast`, which have ordinary SQL
history. A similar project page is bound to an intent and must stay put.
A slug alone cannot tell us which pages the operator intends to move.

## Questions

1. Can we preserve the topic installation and original enrollment evidence
   when authors add selected existing notes? Compare one enlarged group
   with an independent publisher, including reversal and older backups.
2. If the operator stops between SQL and Git, how can the next process
   tell whether the selected rows are protected? Consider later ordinary
   writes, concurrent edits, saved drafts, missing sources and proof of
   the reviewed transition.
3. How should clients tell which pages are available on a cold start
   with a damaged installation? Keep the journal independent, protect
   the new pages and avoid hiding unrelated SQL unnecessarily.
4. Which inputs distinguish an ordinary reviewed page from guidance,
   generated summaries, the capture inbox and pages with operational
   bindings? Keep their consumers working without increasing authority.

## Serving and eligibility options

On restart, [pageServing.ts](../../../src/server/memory/pageServing.ts)
has no verified membership cached. Its prefix checks would send
`projects/observatory` straight to SQL. Trusting an incomplete membership
table could expose stale text. Hiding every project would hide unrelated
work too.

I recommend a separately verifiable inventory of active and pending page
IDs and slugs per installation. Compare it with SQL under the lock held
through the read. Protect matches on either ID or slug. If one publisher
is offline, keep confirmed SQL pages readable, even in the same folder.
If the inventory cannot be verified, withhold every page that writer
could own. Keep journal reads independent. Require a verified publisher
for member reads and saves. Refuse mixed search and context when freshness
is uncertain. [Notes](../../../src/server/memory/notes.ts) should omit
unavailable pages from history, links, graph and file destinations without
offering to recreate them.

The [archive](../../../scripts/page-archive.ts) labels even bound projects
`authored`. Admit only existing `notes/` and `projects/` pages explicitly
reviewed by ID, slug and content. Recheck those inputs under lock with
`in_digest=false` and both `entity_id` and `intent_id` null. Keep `agent`,
`me`, `messaging-rules`, unknown pages, [generated briefs](../../../runner/brief.sh)
and [inbox capture](../../../src/server/device.ts) with their current writers.
[Task context](../../../src/server/graph.ts) reads `agent` even outside
the digest. File edits must grant no role, digest membership or binding.

Restart without the note publisher’s marker. Verify `notes/walks/coast`
stays unavailable while its unselected sibling and the journal open.
Remove only the coast membership row and restart again. Its SQL history
must remain hidden. Separately, bind the observatory page to an intent
after review and verify that admission rejects the entire selection.

## Installation and recovery options

The fictional operator has an editable topic installation and wants `projects/observatory` and `notes/walks/coast` to keep their SQL versions while joining file editing. A nearby intent-bound project page must stay put.

Enlarging the existing group would add those identities to `lor_topic_writer.member` and later Git snapshots. Enrollment evidence survives because `enrollment_pin` fingerprints only the parentless baseline in `scripts/page-writer-core.ts`. Topic `chain` and `scripts/page-backup-history.ts` refuse any later membership change. Dated pages expand membership after publication; topics do not. `reverse()` deactivates the singleton control, so the new notes leave Git with the original topics. An older backup verifies the original pin and smaller member list; restoring it cannot create those files.

An independent publisher would leave that pin, prefix, marker and reverse surface untouched. It needs a second schema, lock and disjoint prefix. Mixed serving coordinates topic and dated publishers (`docs/mixed-page-writer.md`).

The discriminating check is that `enrollment_pin` still equals the baseline snapshot fingerprint, while SQL `member` rows equal `members` of the projected snapshot.

Stop writers first. Before changing membership, observatory and coast have no member row and ordinary SQL saves succeed. After a completed change both slugs appear in `member` and the projected Git snapshot, the pin still matches the original baseline, and an ordinary save raises that an enrolled topic requires the Git writer. A stop after SQL `register` and before Git publication leaves extra member rows, an unchanged Git head and a matching pin; the next process must refuse `open` as unfinished. Projection, a later ordinary write, a concurrent draft and a missing working file stay unresolved until the reviewed digest matches. Proof of the reviewed transition is the observed digest `importReviewed` rechecks under the publisher lock (`docs/installed-topic-writer.md`).

## Decisions

### One installed history, with an explicit addition

Keep the existing installation, original database identity, private ref,
baseline, enrollment pin, repository and prefix. The journal retains its
separate lock, settings and ref. A third publisher would permit separate
reversal. It would also require another registration path, guard family,
file adapter and coordinated backup for ordinary text with the same editing
rules. We accept one availability and reversal boundary for the topics and
added notes. Do not restart enrollment or import previous pages as edits.

The installation and recovery options above describe the current code.
One clarification matters for recovery. `importReviewed` verifies a file
edit to an existing member. It cannot authorize adding a page. Admission
has its own durable review and a distinct transition in the history.

### The unit of approval is a list of existing pages

The operator supplies an explicit list of ID, slug and purpose. Use
`authored-note` for ordinary text and `working-draft` for an unfinished
note an author deliberately wants to edit in a file. Never infer purpose
from a path, previous writer, pasted content or the archive group. Unlike
initial topic enrollment, a deliberate subset is normal. Leave neighbors
alone. Sort by slug in byte order, then by ID. No wildcard or folder selection. Support repeated disjoint lists.
The narrower proposal above would restrict admission to `notes/` and
`projects/`. That would make a folder rename a prerequisite for moving a
working draft, yet either prefix could contain a bound page. Use the
reviewed purpose plus the exclusion checks below.

Require an existing nested slug with the archive's component and length
bounds. Reject an empty list, unknown purpose, duplicates by ID or slug,
noncanonical order, changed identity, existing membership, bindings,
digest inclusion and any unsafe path. Reserve root pages and the
`topics/`, `days/`, `weeks/`, `briefs/`, `inbox/`, `agent/`, `me/`,
`messaging-rules/` and `generated/` families for their own policies.
Inspect every selected page and all versions. A page classified as unknown
by the archive still needs the operator's affirmative purpose and must
pass the same exclusions. An automated refresh, operational writer or
other authority is grounds to leave it out. Neither admission nor a file
edit authorizes a role, binding or digest change.

### Reserve the exact rows before publishing

Use a read-only inspection, a separate confirmed extension and a way to
show and resume an interrupted extension. Inspect a healthy active
installation and verify its journal sibling without repairing either.
Bind the pin to the installation, approved list, current topic revision,
membership, original IDs, complete additions, destination state and
purpose. Recheck after acquiring the topic lock, then the journal lock
for admission, then exclusive page and version locks. An edit committed
first invalidates the pin. Refuse occupied or unsafe destinations before
reservation. Protect later racing files and make both versions recoverable.

Commit the SQL reservation with the reviewed parent, pin, additions and
complete membership evidence. Protect each reserved ID and slug with the
writer guards in the same transaction. A killed process before commit
leaves ordinary ownership unchanged. After commit a second pool cannot
race in an SQL edit. Only the matching operation can resume. Do not
reconcile the new members as part of the old snapshot, infer a new pin
or repair diverged SQL. Refuse new group mutations and incomplete backups
until the operation has resumed. Keep the journal independent. Document
a safe exit before publication and how to finish after it. Avoid parallel
operator actions while an extension is pending.

Require a distinct versioned Git transition. Preserve every old page,
version, receipt and session. Add exactly the reviewed data, including
sparse versions and provenance, with no artificial save. Validate the
same transition in the publisher and offline recovery. Ordinary commits
cannot change membership. Finish projection and settle the reservation
together. A reply lost after commit returns the prior result. A different
request with the same identity must refuse. Earlier commits and sets
remain valid with their own membership. No ref rewind.

### Keep files private across a move

Keep `<prefix>/topics/<rest>.md` and the journal unchanged. New notes use
`<prefix>/authored/<slug>.md` and require the additional literal
`/<prefix>/authored/` in the checkout's local excludes. Enforce it with
the same directory, empty-index-for-that-subtree and effective-ignore
checks as topics. Protect visible Markdown, file state, displaced drafts,
empty directories and unrecognized extra files on capture and restore.
Reuse `lor-topic` with a reviewed slug so existing import receipts and
sessions keep working. Show only verified relative paths and commands.
The file helper does not admit new pages.

### Prove membership or withhold the affected view

Keep independently checkable membership evidence in the installation
for both settled and reserved rows. Verify IDs and slugs against it in the
read transaction. Missing rows do not mean SQL owns a page. Check the
evidence before serving selected notes, unrelated notes, creating a page
or changing a digest. When one marker or setting is lost, prove the
unselected sibling is outside that inventory and keep it usable even on
a cold start. If the inventory itself cannot be established, withhold
the whole possible membership, including nested notes. Preserve healthy
journal reads and edits, operational and guidance boundaries and explicit
errors for damaged guards. Keep mixed readers from exposing stale search,
context or links. Keep a mounted draft without offering a stale file target.
Retain old installations' narrower outage behavior where the old contract
is provable. Do not start old binaries after extending ownership.

### Capture the whole installation or refuse

Keep the existing lock order and one scheduled command. While the first
item is integrated alone, refuse incomplete serving and backups as soon
as an extension is reserved or present. Test that the refusal reaches
the actual command with otherwise valid settings. A pending extension
must refuse backup before success or rotation. An interrupted ordinary
save on a settled extension still needs a recoverable backup. Preserve
the last verified set and document how to resume the extension before
the next capture.

Restore older dated sets, earlier frozen topic sets and extended sets
without the source. Rebind only the new target, validate its locale and
inventory, and install exclusions before restoring private files. Keep
the inactive group in matched backups after reversal. Never replay its
Git history onto newer SQL. Exercise another admitted note on the
relocated active copy.

### Integration

The first item owns the core publisher, guards, file mapping, metadata
and typed read and backup hooks. Publish these interfaces with a small
operator trial before the other items start. The second group of items
owns serving, backup and file commands respectively. Use separate tests
and docs. Route required shared fixes through one checkout at a time.
Run the production build on the build host using tracked inputs only.
Report real storage interruptions separately from simulated browser
delivery failures. No real vault, permission, service or agent data
belongs in this work.
