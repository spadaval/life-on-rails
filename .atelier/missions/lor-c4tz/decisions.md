# An authored page through restart and rollback

## Where is the commit point?

The contributors compared a database write followed by capture, a queue,
and publishing Git first. The first can lose a successful edit from Git.
A queue needs an explanation for stale reads and pending saves. Choose
Git first with a synchronous database view. Use a private local ref, an
expected old object ID and one serialized writer. Do not use the editor's
branch, hooks, index, worktree, or a remote.

Derive the next state with the same rules as
[updatePage](../../../src/server/memory/pages.ts). A database transaction
can calculate and validate that state before exposing any row. Publish
the immutable commit while the change is still private to the transaction.
The successful ref update is the commit point. Only report a normal save
after the transaction commits the matching view. Kill the process on both
sides of ref publication and after the SQL commit. A restart must be able
to finish the published change once without the lost process's memory.
A post-publication error must never invite a second append.

Use a stable operation ID for the trial writer. Repeating a request after
a lost reply returns the prior outcome or an explicit prior-commit result.
A different request with that ID must refuse. An adapter without an ID may
use a checked base for a replacement. Refuse append without an ID on an
enrolled page. Do not automatically replay command text.

## Which views and writers must agree?

The alternative of reading a file in just one client leaves the other
readers on an old version. Keep the existing page view for
[the editor](../../../src/routes/notes.tsx),
[server functions](../../../src/server/functions/memory.ts),
[API](../../../src/server/api/v1.ts), [CLI](../../../cli/lor.mjs),
[search](../../../src/server/memory/search.ts),
[change feed](../../../src/server/memory/changes.ts) and
[assistant context](../../../src/server/memory/context.ts).
The [archive](../../../scripts/page-archive.ts) imports one final body as
`git-import`. That cannot represent a sequence of writer operations, UI
amends or sparse history. Preserve every retained row with its provenance.

Choose the smallest group that has these readers without operational
side effects. Freeze membership by page ID and slug at enrollment.
Select every existing `topics/…` page without a subject or digest flag.
Keep new pages under the existing writer until explicitly enrolled.
For enrolled IDs, refuse changes to digest membership or a subject.
Leave other pages, including linked targets, under the old writer. Never
allow a second process without the pilot configured to edit an enrolled
row.

## How do we keep the trial reversible?

Use an isolated local PostgreSQL test database and an operator-created
disposable Git checkout. Keep the pilot disabled on application startup.
No serving migration or new service. A test-only control table and write
guard installed by the rehearsal can record ownership across processes.
Refuse uncoordinated changes to enrolled pages and history, including
direct SQL through an older process. Do not rely only on an in-memory
registration or a prompt. Keep ordinary reads and unrelated writes working.

Use one normal Markdown path per slug and explicit metadata sufficient
to reconstruct the current row and retained history. Reject unsafe paths,
foreign roots, unexpected ref ancestry or invalid metadata before writing a
view. Pin the original snapshot. Keep it readable through the switch back.
Do not import untrusted working files as instructions. Out-of-band Git
edits, normal app activation and subject changes are later work.

On restart resolve an unfinished publication before the rehearsal serves
a request. Do not claim a stale view is fresh. Refuse unexplained view
divergence. Demonstrate a rebuild from Git even if the enrolled rows are
missing from an empty test copy. To reverse, pause this writer, reconcile
the last commit, compare all fields, and hand back write access in one
transaction. Never reset to the enrollment snapshot after an edit.
