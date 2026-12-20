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
