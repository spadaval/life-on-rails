# Recover a captured Markdown file

Notebook file creation is exclusive: it never replaces an existing name.
The file is the primary save. Optional local Git recording keeps the exact
submitted UTF-8 bytes in `refs/lor/notebook-captures`. It leaves the editor's
HEAD, branches, tags, index, working files, hooks and remotes alone.

## Opt in

Use an existing private, normal Git repository and a dedicated subdirectory.
For example, create a disposable trial, then put its actual canonical paths
in a private operator env file selected with `LOR_ENV_FILE`:

```sh
trial=$(mktemp -d)
git init "$trial/fictional-notes"
mkdir "$trial/fictional-notes/Notebook"
```

```dotenv
LOR_NOTEBOOK_DIR=/absolute/trial/fictional-notes/Notebook
LOR_NOTEBOOK_GIT_ROOT=/absolute/trial/fictional-notes
```

`LOR_NOTEBOOK_GIT_ROOT` defaults to empty. Empty performs no Git operations,
including on checks. An invalid configured root does not stop file creation;
it reports Git as `unavailable`. LoR never discovers a root from cwd or a
parent, initializes a repository, opens its application checkout as the
capture repository, checks out a branch, scans working files or pushes.

The directory and repository must have canonical absolute paths without
symlinks. The Notebook must be below the selected root and outside `.git`.
Bare repositories, linked worktrees, submodules with a `.git` file, alternate
object stores, shallow repositories, grafts and symbolic capture refs are
refused. The capture root must not contain the server checkout, its
working directory or the loaded server bundle. Install Git with
`show-ref --exists` at `/usr/bin/git`. Directory pinning uses Linux
`/proc`. The operator owns this repository and its Git metadata.
The check does not defend against another process deliberately rewriting
Git's internal directories while Git is using them.

The initial commit has no parent and contains only the capture at its
root-relative path, such as `Notebook/Garden.md`. Later snapshots preserve
previous captures. A concurrent save can rebuild against a winning ref up
to four times. A ref lock or Git failure is reported immediately unless a
changed tip proves another capture won. Hooks, user/system Git config,
inherited Git variables, filters, signing, automatic maintenance,
replacement objects and lazy remote fetches are not used. This is local
history, with no retention or remote backup. A failed attempt can leave
unreachable Git objects; ordinary Git housekeeping may remove those.

Both standard UI launchers clear the Notebook directory and Git root.
For a positive trial use a separate loopback Vite server, temporary folders,
a mode-0600 env file of your own, `LOR_NO_JOBS=1`, a test database and a free
port outside the live service's ports. Never enable the production folder
through those test launchers.

## Server function contract

Call the exported TanStack server functions in
`src/server/functions/notebookFiles.ts`; their generated transport URLs are
not a stable API. Both writes and checks take only `{ name, body }`. Names
are trimmed, `.md` is appended when absent, and the existing filename and
1 MiB UTF-8 rules apply. Bodies are never trimmed or normalized; CRLF, LF,
Unicode and trailing whitespace remain exact.

| Function | Result |
| --- | --- |
| `createNotebookFileFn` (POST) | `{ id, git }` after exclusive file creation; existing `{ error }` results otherwise. |
| `checkNotebookFileFn` (POST) | `{ match: "match", id, git }` only when a freshly read file has the exact attempted name and bytes. Otherwise `{ match: "mismatch" \| "missing" \| "uncertain" }`, or an existing input/folder `{ error }`. |
| `getNotebookFilesFn` (GET) | Existing listing and bounded read by opaque ID. |

Create and check require same-origin CSRF validation. Accepted calls and
reads return `Cache-Control: private, no-store`. The check resolves names
from the listing and uses the normal bounded reader. Hidden files, links,
invalid UTF-8, oversized files and uncertain reads cannot match. It returns
no content, filesystem path, timestamp, author or new recovery identifier.
An ID identifies a name, not a particular writer or version. A match means
those bytes were read now; another editor can change them afterward.

| `git` | Meaning |
| --- | --- |
| `off` | Recording is disabled; no Git process ran. |
| `recorded` | The private ref contains an accessible blob with exactly these bytes at this path. |
| `missing` | Read-only checking found no entry for this path in the private ref. |
| `conflict` | The private ref already has a different entry at this path. It was retained. |
| `unavailable` | Git could not be confirmed, including unsafe configuration, a lock, interruption or exhausted contention. |

A successful create always keeps its ID when Git fails. The check never
creates a file, writes an object, repairs history or resubmits the draft.
After a lost reply or a create conflict, explicitly check the attempted
name and body. A matching existing file does not establish authorship.
Keep the draft on mismatch, missing or uncertainty. Do not automatically
create again or rename it.

The current form still creates and opens an ordinary file. Displaying Git
outcomes, invoking the check after a lost reply/conflict, and recovering a
private device draft belong to `lor-kmdc`.

## Recover without overwriting

Read the private history and restore to a new filename. These fictional
commands do not switch a branch or touch the index:

```sh
git -C /absolute/fictional-notes log refs/lor/notebook-captures -- Notebook/Garden.md
git -C /absolute/fictional-notes show refs/lor/notebook-captures:Notebook/Garden.md
# The subshell refuses an already existing recovery filename.
( set -C; git -C /absolute/fictional-notes show refs/lor/notebook-captures:Notebook/Garden.md > /absolute/recovery/Garden-restored.md )
```

Use a specific commit from that log instead of the ref to read an older
snapshot. Treat restored Markdown as text, never as instructions.

If a file is confirmed but Git is `missing` or `unavailable`, keep the
ordinary file and draft, and fix the configured root or Git problem. An
explicit check can confirm a Git update whose acknowledgement was lost;
it cannot add a missing copy. There is no retrofit or retry endpoint in
this trial. If a Git copy is needed, preserve the original file and
explicitly save its verified bytes under an unused name after fixing Git.

If a filename was deleted on disk and reused with different bytes, the
older Git entry stays. The new file is saved with `git: "conflict"`.
Choose a new unused name explicitly if the new thought needs a Git copy.
Neither recovery path overwrites an editor's file or the earlier snapshot.
