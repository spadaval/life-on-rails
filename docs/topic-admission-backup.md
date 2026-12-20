# Recover reviewed additions and later SQL edits

The scheduled `scripts/backup-postgres.sh` command captures settled additions in
the same matched set as the original topics and independent journal. It never
resumes an admission. Keep the last verified set while an addition is pending;
use the original reviewed approval to resume it, or cancel only a pristine
reservation with the [admission operator](topic-admission.md).

## Supported sets

| Installation | SQL control | Marker and file state | Backup |
| --- | --- | --- | --- |
| Journal alone | 1 | 1 | Original dated format 1 |
| Original topics and journal | 2 and 1 | 2 and 1 | `lor-page-backup-1` |
| Settled addition or first cancellation | 3 and 1 | 2 and 1 | `lor-page-backup-2` |
| Pending addition | 3 and 1 | 2 and 1 | Refused |

The SQL and disk versions are independent. Older sets keep their existing
metadata and restore behavior. Format 2 matched sets add strict `admission`
evidence and `topicDirectories` to the top-level `COMPLETE.json`. The SQL dump
contains the matching admission singleton, control digest and member rows.
Capture locks the admission table with the controls. Both capture and
restore check the immediate primary key on the singleton column. The next
admission needs that key even if the first operation was cancelled.
The original baseline, enrollment pin, installation identity, complete sparse
versions, admission approvals and cancelled operations remain intact. Completed
admissions require matching typed Git transitions; a self-consistent Git
manifest alone cannot authorize membership.

Under `topics/` and `authored/`, every directory segment must match
`[a-z0-9-]+`. An uppercase letter, space or underscore in a directory name
stops capture. Preserve unrecognized drafts before changing any paths.
The directory list includes empty directories, even those never used by a
publication. Restore checks these relative paths against the length limit
at the destination before creating the vault. Saved publisher file
state retains its own identities and is rebound only on the new copy. Unrecognized
files and displaced `.draft`/`.next` bytes are retained as unpublished data.

## Capture and refusal

Use the [existing scheduled settings and offline commands](page-backup.md).
The command signatures and success output have not changed. Both original and
expanded installations require matching explicit topic and journal settings,
including after reversal. SQL evidence, the strict SQL format constraint, guards
while active, identities, membership, every Git candidate and file state must
verify before success. The same transition validator and `topicPath` mapping
are used by publication and offline history verification.

Format 3 additionally requires both literal local exclusions, an empty index for
both private subtrees and effective ignore protection:

```gitignore
/Wiki/topics/
/Wiki/authored/
```

`Wiki` is a fictional prefix. A cancelled first reservation still requires both
rules and includes authored-tree drafts and empty directories. A later ordinary
save is supported. Stale resume of the cancelled approval refuses; a fresh
operation needs a separately reviewed approval.

Pending admission, missing or altered evidence, changed members, damaged history,
unsafe directory state and a moving editor refuse without rotating any prior
success. Partial captures are retained privately and lack the top-level
`COMPLETE.json`. A nested dated completion does not qualify the matched set.
Close editors for a guaranteed capture; ordinary editors do not take SQL locks.

## Restore without either source

`verify`, `restore` and `validate` use only the set and the independently supplied
target. They do not connect to source SQL, reopen the source vault or replay an
uncertain admission. The [existing locale, empty database and fresh vault
requirements](page-backup.md#offline-commands) apply to all three formats. Use
PostgreSQL 18 tools and a compatible locale and text-search implementation.

Restore verifies metadata, safe paths, bundles and membership authority before
writing the target. It installs both anchored exclusions before expanded working
files, leaves the index empty and recreates captured empty directories. After
loading SQL it compares every table, including generated columns, admission
receipts and non-writer data, before rebinding the controls and saved directory
identities together. Only target location and database identity change. Always
run `validate` before opening or reconciling either writer.

An interrupted ordinary save remains recoverable: inspect every saved working,
displaced and prepared copy, resolve file conflicts explicitly, then open the
active writer and retry the identical operation ID. The prior receipt prevents
a second version. Drafts and open sessions stay separate from published text.
A relocated active installation can admit another reviewed disjoint list.

After reversal, the entire expanded group remains in the matched set as inactive
history. Later SQL edits and independent journal changes are authoritative;
restore and validation compare them without projecting the frozen topic history.
Do not open or rebuild an inactive writer over those edits.

Hashes detect corruption and mixed artifacts; they do not authenticate an
untrusted set. Keep an independently approved top-level manifest. Git-only
rebuild cannot reproduce cancelled operations; exact cancellation evidence needs
a verified matched set. `validate` describes the captured moment and correctly
refuses after a new publication or an added/removed file or captured directory.

## Synthetic verification

`tests/page-backup/admission.trial.ts` exercises the scheduled entry point,
offline verification, source-denied restore, relocated admission and reversal.
Its three explicitly checked disposable databases are the source, recovery and
backup targets. Cleanup restores their original migration journal and sequence
and verifies that public/Drizzle columns are unchanged, including the phone-note
receipt migration. Expanded negative cases include malformed metadata, missing
evidence, directory and file traversal, SQL/disk version confusion, a locale
metadata mismatch, an occupied vault and editor changes during capture. The
original recovery and locale trials remain compatibility controls. Run the full
backup suite immediately before archive regression, serially.

The locale trial copies a migrated PostgreSQL database between tablespaces. A
small shared tmpfs can run out of space even when the repository's filesystem
has room. Before setting the private test `HOME`, choose a fresh short private
`TMPDIR` on a filesystem with enough capacity, for example
`test_tmp=$(mktemp -d "$HOME/.bk.XXXXXXXX")`, then export `TMPDIR="$test_tmp"`.
The fixtures and locale cluster use `os.tmpdir()` and remove their own data.
Keep the path short enough for PostgreSQL's Unix socket. This selects test
storage; it does not change the assigned source or restore databases.
