---
schema: atelier.item
schema_version: 3
id: lor-e7yt
title: Make the vault's Markdown files LoR's original notes
status: changes_requested
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- e41cd39b-cea4-4d4c-9a68-bc670feb56ef
ready: null
trivial: null
caused_by: null
created_at: 2026-12-22T18:34:42.581Z
---

## Goal

The owner and any agent edit LoR's notes as ordinary Markdown files, in any editor, and LoR
shows the change at once with nothing to review, import or permit. This replaces the page
publishers, admission records and hidden Git refs, about 25,000 lines with their tests, which
the owner called overkill.

## Ready for review

- [x] With `LOR_VAULT_DIR` set, every page except `briefs/*` and `inbox` is a Markdown file under `Journal/days`, `Journal/weeks` or `Wiki`, `agent`, `me` and `messaging-rules` included.
- [x] A file changed by another program is what the next request shows, in reading, search and history.
- [x] A save in LoR reaches the file before Postgres commits. It never overwrites a file changed since the text was read, and if the file cannot be written, Postgres does not change.
- [x] `person:`, `project:` and `digest:` lines set what a page is about and whether every run loads it. A contact merge or deleted project updates the file.
- [x] An empty page index is rebuilt from the files with the same slugs, titles, text, subjects and digest pages.
- [x] Deleting or renaming a file does what it says, and an unmounted folder or another branch removes nothing.
- [x] Only note files are committed and pushed, on `main`, after two quiet minutes; failures show in `lor status`.
- [x] No test, demo or test server can write to the owner's notes or message the owner's assistant thread.
- [x] Mail replay protection and the phone's note receipts still work.
- [x] The one-off cutover (`cutover.ts` beside this item) keeps every page's text, title, subject and digest flag.

## Scope

In: the page store, its consumers, Notebook capture's Git copy, the prompt rules that kept
unattended runs off the standing pages, docs. Out: briefs and the phone inbox, which stay in
Postgres; the Assistant's submission recovery; pulling from GitHub, which `notes_git` reports
as a refused push but does not do.

## Report

Notes are plain files now. `src/server/memory/vault.ts` keeps the `page` table in step with
them, `noteFile.ts` reads the lines at the top, `vaultGit.ts` commits and pushes.
`docs/notes-in-files.md` is the whole contract. The publishers, admission and reversal tools,
their backups, trials, settings and docs are gone.

Judgment calls worth a look:

- The outside edit always wins over the index, and a LoR save against older text is refused as
  `stale-base`, which Notes already merges. There is still a gap of microseconds between the
  last comparison and the rename in which another program's save could be lost.
- Deletion waits for two passes of the minute job, because editors replace files by removing
  them first. Nothing is removed off `main`, when a note folder is missing, or when more than
  half the files vanish.
- Taking out a `person:` or `digest:` line takes effect. A file replaced whole, with no lines at
  all, gets them back, so an agent rewriting `agent.md` cannot drop it from every run.
- `page_version` stays, for the history, "take back" and who-wrote-it marks. Git is the second copy.
- The brief still reports changes to the standing pages; nothing blocks them.
- The retry IDs on page writes (`--operation-id`) are gone. A blind retry of `--append` after a
  lost reply can repeat the text, as it could before the publishers.

Found on the way: the database tests loaded the owner's live env file, including the live T3
address, and failed on it. They now take only the test database's address from it.
`pnpm test:db:fast` runs them in 30 seconds instead of 90, on throwaway clusters.

The phone note trials (`tests/note-capture`, `tests/note-recovery`) were built on the removed
writers. `tests/db/noteCapture.test.ts` keeps the server's promises covered; the Android
rehearsal's server half is only in Git history.

Verified: `pnpm test` (530), `pnpm test:db:fast` (378), typecheck, build, the notes and people
UI flows, the Notebook browser test, and a production build driven in Chrome with a fictional vault: typing in Notes
reached the file, an outside edit appeared on focus and merged with unsaved typing, and the
jobs committed and pushed. The cutover ran on a restored copy of the live database and folder:
all 132 files written, the index checksum unchanged, and the same checksum again after
rebuilding the index from the files alone.

### Responses

- 1-3spy.1: fixed in 14b87a284d2deba0d9e2857b23a7d983e37fb779
- 1-3spy.2: fixed in 0d6a40486e901da3a988fc3b99c1992aaed55d16
- 1-3spy.3: fixed in a326631d5b88b41d7e8757e25e6ea9fcbfef94b8
- 1-3spy.4: fixed in fb0c3f3f1f50201ed8ee62972f5f9c3813d70e48
