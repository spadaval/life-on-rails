---
schema: atelier.item
schema_version: 3
id: lor-qk2q
title: Keep the Notes editor on the latest save when a reread arrives late
status: approved
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A43f59958-6860-4492-8352-46fe3f4592f1
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T21:11:54.743Z
---

## Goal

Returning to a dirty Notes page must keep the latest save and the text
typed since. The focus read can start before the debounce timer fires
and finish after a save, potentially replacing its status or merging a
head that belongs to that save. Resolve lor-r2pv/1-ntqd.2 before a
file editor starts competing with these same controls.

## Ready for review

- [x] Demonstrate the race in a repeatable real Notes editor test. Hold
      the response to a focus or manual reread, let a save or newer
      read complete and release the old result. Show that a late success
      or error cannot erase the draft, its new base or a newer refusal.
- [x] Preserve autosave, typing while a write is running, a lost reply
      followed by explicit reread, actual concurrent changes and the
      owner's choice in a conflict. Never retry an uncertain save just
      because focus returned. Cover clean and dirty navigation.
- [x] Run focused tests and typecheck. Exercise the actual Notes browser
      and record the verification path, commands and limits.

## Scope

Bound the change to the editor and the focused checks needed to exercise
it. Use existing page APIs and synthetic fixtures. No change to delivery,
the database, writer activation or the look of the app.

## Report

An obsolete Notes reread can no longer replace the state of a newer save,
read or conflict. `LiveBody` gives each reread a generation, invalidates it
when a write starts or a newer head is accepted, and checks that generation
before applying either a success or an error. Reads cannot start during a
write or clash, and unmount invalidates pending reads. Autosave keeps its
existing debounce and never waits for a slow read.

Reproduced the bug before changing the editor with
`tests/notes-reread.browser.mjs`: hold a completed focus response, let real
autosave finish, then deliver the old response as a transport failure.
The editor changed from Saved to Not saved with the obsolete error. The
same case passes after the fix.

The new browser trial passed all seven case groups through the actual
CodeMirror editor, server functions and topic writer on loopback port 3983.
It covers late success during a pending save, newer typing using the saved
base, a newer lost reply surviving an older success, overlapping manual
rereads with success/error completion reversed, a real nonconflicting
agent edit, a genuine stale-base clash surviving a late error and blocked
navigation, the owner's deliberate conflict choice, and clean/dirty/refused
navigation. Exact CodeMirror bytes and real persisted bodies agree. Focus
acknowledges an uncertain published save without sending another write.
Delivery barriers hold completed real responses; persistence is not mocked.

Followed `docs/topic-writer.md` and verify-lor's Notes/editor guidance with
an isolated incognito browser, a disposable HOME/cache/Git repository, an
empty env file, disabled jobs and only the two supplied pre-migrated
fictional databases. The standard `runTopicBrowserTrial()` passed again
after the fix, with amended history `[6, 4, 1]`, final history
`[9, 8, 7, 4, 1]`, and the v9 change item. Disconnecting only the disposable
Git directory preserved the exact draft through a real refused save and
focus reread; restoring it and explicitly retrying saved the draft as v10.
Saved JSON results before/after the fix and a final screenshot outside the
checkout. The repeatable commands are in the rehearsal document.

Checks passed: `pnpm test:topic-writer` (25), `pnpm test:topic-memory` (21),
`pnpm test -- --maxWorkers=1` (425), `pnpm typecheck`,
`node --check tests/notes-reread.browser.mjs`, `git diff --check` and
`atelier check`.

Closed both trial tabs, stopped the rehearsal server before reversal, and
returned the latest source pages to the ordinary writer. Both databases
retain their prepared schema and have no topic trial guards; the source
has its two fictional pages and the rebuild database is empty. Disposable
Git objects remain available for inspection.

Review reproduced two more races. Returning to the saved bytes did
not invalidate a failing focus read. Typing before a save failed armed
a timer that retried the write without a decision. Both regressions
failed on the reviewed code. A save now invalidates older reads even
on undo. A pending write schedules the newer text only on success.

All nine browser scenarios then passed, with no page error or outbound
request. The server returned the latest rows to ordinary ownership. A
parallel rehearsal also showed the CLI test competed with Vite for port
3983. Its test listener now gets a free loopback port from the OS. With
Vite running, all 27 topic and 21 memory checks passed on independent
copies. All 425 unit tests, typecheck and repository checks passed.
This exercise used the Vite client. It leaves production assets and
Android unverified.
