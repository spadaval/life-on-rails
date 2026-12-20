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
the possible membership under the damaged-inventory rules below. Preserve healthy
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

Keep dated format 1 and frozen `lor-page-backup-1` readable. Use
`lor-page-backup-2` with the admission evidence for format 3, including
cancellation. Restore all three without the source. Rebind only the new target, validate its locale and
inventory, and install exclusions before restoring private files. Keep
the inactive group in matched backups after reversal. Never replay its
Git history onto newer SQL. Exercise another admitted note on the
relocated active copy.

### Contracts shared by the four implementations

These names define the wire format. The publisher owns the types and
publishes importable helpers before serving, backup and import start.

**History.** Add an optional strict `admission` to the installed topic
manifest only. Require `kind: "lor-note-admission-1"`, installation UUID,
operation ID, parent OID, sorted additions with ID, slug and purpose,
addition snapshot
digest, prior inventory digest and confirmation pin. Include every input
needed to recompute that pin. Check unsafe or occupied disk paths again
at execution. Do not put absolute paths or machine-specific inodes into
Git. Keep the baseline and every ordinary commit free of this field.
On a marked direct child preserve all prior pages, versions, receipts
and sessions exactly. Require zero new receipts or sessions and
exactly the declared additions including all retained versions. Forbid
overlap by ID or slug. Recompute the hashes and the actual parent. A
plain child retains exact membership and current edit rules, including
the existing latest-typing amendment rule. Both `PageWriter.chain` and
`verifyHistory` must call the same exported transition validator. A
self-consistent edited Git declaration alone cannot authorize a new
member. Compare settled admissions with the SQL evidence on open and
capture and with the captured inventory on offline verification.

**Reservation.** Add a versioned singleton on
`lor_topic_writer` named `admission`. Bind its existence to the control
row so a missing table or row cannot look like the earlier installation.
Keep independent canonical ID and slug evidence for the settled group,
the settled approval records and their child OIDs, and at most one
pending approval with the reviewed parent, full selection, purposes,
digests and pin. Bind to the original installation, baseline and pin.
Use the immutable approval and reserved SQL rows to rederive the whole
addition. While pending, `member` equals the disjoint union of settled
and reserved rows. When settled it equals the settled evidence alone.
Store the added authority evidence and the reserved members in one
transaction and recheck before publishing. Drain writers before the
operator window. Test two real default-isolation pools as well.
Account for any earlier long-lived
transaction which could see a pre-reservation snapshot. Never silently
accept diverged SQL. A normal open, reconcile, reversal or capture must
refuse a pending extension. Only the exact operator resume can advance
it. A cancellation is allowed only before any publication or recovery
state has changed, with a verified parent and exact reservation. Resume
must use its own evidence and topic lock, independent of an outage of
the journal. Normal helpers never finish an admission.

**Mapping.** Export one relative path function for the working tree and
Git blob. Both names must be identical. The installed topic path uses the
original slug. A valid addition has the nested archive syntax and bounds
above, excludes every reserved family and maps to
`<prefix>/authored/<slug>.md`. Reuse that function and its classification
in commit, load, sessions, directory checks, `checkBackupPath`, restore,
serving and `lor-topic review`. Test both anchored exclusions through
`git check-ignore` and an empty index for each protected tree at admission,
open and restore. Never consume a path supplied by the author command.

**Dispatch.** Define possible members as every `topics/` slug plus
every syntactically eligible nested addition before testing bindings,
purpose or digest state. That predicate is the cold fallback when the
expanded inventory is unverifiable. In `scopeFor`, take the topic lock
for every such candidate and for mixed reads. Use the verified SQL
evidence even on a cold marker outage. A cache hit or a missing member
row alone proves nothing. `select` and `owns` must cover settled and
reserved rows by ID or slug. Treat mismatched IDs as a refusal. Route
active members to the installed writer on update. Never create a second
copy or change their digest through SQL. With pending admission refuse
the writer's group. With a verified inventory, unselected siblings stay
on their existing SQL paths for reads, updates, creates and digest
checks. Uncertain membership uses the withholding rules below. Exclude
those pages from Notes, graph, links, history and creation suggestions.
On the first verified read show the shared path and `lor-topic review`.
Keep a provably legacy installation on its existing scope. Reversal
takes the entire expanded group back to SQL under the existing settings
contract.

### Proof, cancellation and recovery

On first reservation, atomically move the topic SQL control from format
2 to format 3 and add `control.admission_digest`. Hash the canonical
admission row, including settled and pending inventory, the control's
installation UUID, baseline and enrollment pin. Retain format 2 on
disk for the marker and file state. Teach the directory validator the
second subtree. The extra table, field and control format must agree.
The verified guard definitions must still cover all reserved members.
A stale cache cannot heal missing evidence.

A lone missing marker or setting does not undermine otherwise intact
SQL evidence. Under the topic advisory lock, check SQL identity, format,
member rows, the evidence digest, guards while active and matching page
identities. Cross-check receipts of admission against Git whenever
available. Treat any disagreement as damage. This protects against a
single outage or partial restore. It cannot detect jointly replaced
coherent old SQL and unavailable Git. Drain and recover that case from a
verified matched set. An administrator deliberately rewriting all proof
is outside the guard contract.

Cancellation requires the ref and projected revision to equal the
reviewed parent, exactly `[parent]` in the marker, synchronized parent
state and no pending file install. Once `allowPublication` records a
candidate even with an unmoved ref, only resume is safe. Never call
`resumePublication` for a pending admission from `observe`, `open`,
`reconcile` or `inspectForCapture`. Use a read-only operator status.
Allow manual recovery of the specific file conflict without advancing
unreviewed work. On cancel release just the reservation and its added
member rows atomically. Keep format 3, both exclusions and proved prior
membership even after cancelling a first addition. Record cancellation
so stale resume refuses. A new attempt must be separately reviewed with
a fresh operation identity bound into its pin. Preserve completed approval
records across later edits and disjoint admissions. Serve and back up
the resulting format 3 installation normally.

Check extended `rebuild`, `restoreGuards` and `removeGuards`. Rebuild
from completed Git admissions reconstructs format 3 evidence, mapping
and membership and requires local path protection. A Git-only rebuild
has no cancelled operations to replay. Use a matched set for exact SQL
evidence, including cancellation records. Refuse to rebuild over a
reservation or existing control. Refuse guard repair during a pending
operation or on invalid evidence. Require an inactive verified control
to remove guards. Exercise removal after reversal and check newer SQL.
Keep earlier installation and trial behavior.

### Accepted storage formats

`lor-prmg` supplies one `validateTopicEvidence` contract for SQL
discovery and offline verification. Include explicit checks for these
combinations. Never equate the SQL version with the disk version.

| Installation | SQL control | Marker and file state | Recovery set |
| --- | --- | --- | --- |
| Journal | 1 | 1 | Dated alone or the dated part of either matched set |
| Original topics | 2 without admission data | 2 | `lor-page-backup-1` |
| Expanded or first addition cancelled | 3 with valid admission row and digest | 2 with both protected subtrees | `lor-page-backup-2` |
| Addition reserved | 3 with matching pending evidence | 2 with both protected subtrees | Refuse until resumed or safely cancelled |

In the first reservation transaction replace the original SQL
`CHECK (format = 2)` with a strict format 3 constraint. Preserve the
working guard functions and triggers. New initial installations still
start at 2. Use the shared contract for control checks, rebuild and
guard management. A validated format 3 SQL inventory can identify
unselected siblings under the single-fault assumptions above. When
disk is available verify its independent format, UUID, prefix, ref,
history and file state as well. Refuse every other version pair, missing
or altered admission evidence and unexpected membership. Require this
contract in serving discovery, scheduled backup, `verifyHistory`,
offline validation and restore, including inactive ownership.

### Rollout between items

Before the three dependents land, add temporary gates in
`pageServing.ts`, `client.ts`, `notes.ts`, `lor-topic.ts` and the
scheduled command. On extension traces, including first reservation and
cancellation, refuse affected direct and mixed reads and writes, Notes
fallback, the file command and backup. An old registration, a jobs-off
process or a direct handler cannot bypass these gates. Check actual
`readPage`, `getNotes`, `lor-topic` and `backup-postgres.sh` calls with
otherwise correct settings. Keep legacy installations working. Each
dependent replaces its own refusal. Do not deploy intermediate revisions.

When the final coordinator cannot verify membership, allow positively
excluded root and reserved-family pages and the independent journal.
For possible additions, a confirmed bound or digest row cannot be
admitted. Keep those reads available unless independent evidence also
claims the row, in which case refuse on conflict. Withhold every other
possible member, including missing targets. Refuse creation and digest
changes in the uncertain scope. Compute this in one transaction with
both ordered locks for mixed Notes fallback. Pass omissions to the
client without returning hidden names or links. A healthy SQL sibling
during a marker outage requires valid evidence. No stale exception based
on a previous read.

Before separating work, exercise `filesStatus`, `beginSession`,
`endSession`, `reviewFile`, `importReviewed` and `resolveFiles` in the
installed writer on a nested addition. Preserve an open topic session
and an unrelated disk draft across admission. The helper item owns only
the user command, its examples and tests.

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
