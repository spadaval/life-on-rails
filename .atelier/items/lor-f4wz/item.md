---
schema: atelier.item
schema_version: 3
id: lor-f4wz
title: Keep a local Git copy of a captured note without staging any other file
status: changes_requested
mission: lor-kq8r
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3Acd745ce1-f49e-4d49-a2db-c862dc0c52ca
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T17:58:37.681Z
---

## Goal

Recover one saved thought from local Git without changing what the editor
has staged. Distinguish an existing identical file after a lost reply
from a name conflict and from a confirmed Git copy.

## Ready for review

- [x] Preserve the existing create and read boundaries and the default file-only mode. Keep a same-name create exclusive. Verify exact name and body only on a CSRF-protected POST with private, no-store responses. Use the listing and bounded reader, never a client-supplied path. Check the private Git copy read-only too. Return only match state, Git outcome and the existing opaque file ID on match. Never echo the contents or claim authorship.
- [x] Opt into a dedicated local ref with an server-configured absolute canonical Git root. Empty disables all Git work. Never infer a repository from cwd or open the application checkout as the capture target. Test the expected relative path and exact UTF-8 bytes including line endings. An initial snapshot contains only the note. A later save preserves earlier captures.
- [x] Prove no change to HEAD, working copies except the new file, the shared index, hooks or remotes. Exercise an unrelated staged change, hostile inherited Git settings, concurrent saves and an editor changing a name or body. Never stage the editor's text or replace prior content. Exercise disjoint concurrent paths and a reused name after deletion on disk.
- [x] Simulate failure after creation. Return the file ID, distinguish the missing Git copy and document explicit recovery. Refuse unsafe roots, paths, links and ambiguous states. Keep private locations and contents out of diagnostics.
- [x] Document opt-in and restore commands with fictional data. Test the server functions and focused suites and run typecheck. Clear the new Git root in both ui-server.sh and ui-dev.sh and test the guard. Use only a disposable Notebook fixture with its own LOR_ENV_FILE.

## Scope

File helper, server functions, optional Git recording, examples and tests.
Keep the form usable while the dependent client item is pending. No
automatic reconciliation or change to any branch or tag.


## Report

A captured file now survives a Git failure without losing its ordinary-file
confirmation. Optional recording uses only `refs/lor/notebook-captures` in
`LOR_NOTEBOOK_GIT_ROOT`; the setting is empty by default. It builds an initial
capture-only tree, preserves previous captures, and advances that ref with
compare-and-swap. It never advances HEAD or uses an index. Git gets a clean
environment, disabled hooks/signing/maintenance/lazy fetches, and stdin bytes
from the submitted draft rather than a later editor read.

`createNotebookFileFn({ data: { name, body } })` retains exclusive creation and
returns `{ id, git }` after a successful file write, including when Git is
unavailable. Existing `{ error }` results remain. The new
`checkNotebookFileFn({ data: { name, body } })` is an explicit, read-only POST:
it returns `{ match: "match", id, git }`, `{ match: "mismatch" | "missing" |
"uncertain" }`, or an input/folder `{ error }`. It resolves the normalized
name from the directory listing and compares the bounded reader's exact
UTF-8 text. It never returns content or authorship, writes Git objects,
creates a file or retries a save. `git` is `off`, `recorded`, `missing`,
`conflict` or `unavailable`; recorded checks read the actual Git blob.
Both POSTs are CSRF protected and accepted results are private/no-store.
Existing no-store GET reads remain unchanged.

Validation:

- 36 tests pass across `tests/notebookFiles.test.ts`,
  `tests/notebookGit.test.ts`, `tests/notebookFunctions.test.ts`,
  `tests/notebookLaunchers.test.ts` and `tests/shots.test.ts`.
  The final run selected the trial's private temporary `LOR_ENV_FILE`.
- Disposable Git repositories prove byte-for-byte shared-index preservation,
  unchanged editor HEAD/branches/tags/config and unrelated files, capture-only
  first trees, exact Unicode/CRLF/trailing whitespace, preserved history,
  inherited Git override isolation, hooks/filters not running, concurrent
  disjoint saves and deterministic ref contention, editor rename/body races,
  reused names, a ref lock after an earlier capture, SIGKILL during Git,
  missing Git blobs, unsafe roots, symbolic refs, object fanout links and
  private reflog links. No Git process runs when disabled.
- Real server functions were called over HTTP on a dedicated loopback Vite
  fixture with temporary Notebook/repository paths, an own mode-0600 env
  file, jobs off and the isolated migrated test database. Recording enabled,
  recording off and Notebook disabled all passed. The enabled pass checked
  an ignored create acknowledgement, exact reconciliation, another create's
  conflict, differing line endings, an editor rename, Git ref-lock failure
  with a retained file ID, and read-only reporting of the missing Git copy.
  Cross-origin and originless POSTs returned 403; GET on either POST returned
  405. Accepted calls and the ordinary read returned private/no-store.
  `/notebook-files` returned 200. The trial server was stopped afterward.
- `pnpm typecheck`, `git diff --check` and `atelier check` pass. Launcher
  probes prove both scripts clear inherited folder/root settings before
  startup without starting or stopping a real service.

Setup, API meanings, opt-in, explicit recovery and non-clobbering restore
commands are in `docs/notebook-capture.md`, with the product spec and env
example updated. No form change belongs here: `lor-kmdc` will display the Git
outcome, invoke checks after conflicts/lost replies, and recover device
drafts. Browser interaction acceptance remains with that dependent item.
Checking does not retrofit missing history. Preserve the file and draft;
fix the Git cause and explicitly save verified bytes under an unused name
if a new Git copy is needed. A reused name retains its previous Git entry.
The implementation assumes operator-owned Git metadata and Linux `/proc`;
it refuses linked worktrees, submodule gitfiles, bare/alternate/shallow
repositories and unsafe links. Deliberate concurrent mutation of Git's own
internal directories is outside this trial. Failed attempts may leave
unreachable objects. No deployment, push, merge, heavy build or other
checkout was used. This branch remains checked out for independent review.

### Retest after round one

All six new regression cases failed before 5e59548d and passed after it.
They cover a Notebook under a running checkout, a nested server directory,
the working directory, a bare config, a dangling symbolic ref and a corrupt
loose ref. The latter two fail before a blob write. This also fixes the
deferred bare-repository finding. The recording host needs Git with
`show-ref --exists` support.

A production Vite build ran in a throwaway checkout against an isolated
test database with jobs and delivery disabled. At 390 pixels a real form
submission created the exact ordinary file but no capture ref when the
designated Git root was the running checkout. With a sibling test project
the same form recorded the exact bytes. Both POST responses specified
no-store. The 42 targeted tests, 413 unit tests and typecheck passed.

### Responses

- 1-c77w.1: fixed in 5e59548dfa4359ff34c73de7fc64e6db4ff0fc3e
- 1-c77w.2: fixed in 5e59548dfa4359ff34c73de7fc64e6db4ff0fc3e
