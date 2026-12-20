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
