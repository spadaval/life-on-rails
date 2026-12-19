---
schema: atelier.review
schema_version: 3
round: 1
commit: cc33ce1b230258428e37bfdb7a7a3d0f45ec1b08
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3Abdcf0b09-b429-478d-8798-2b6ddefdca2f
model: null
verdict: approve
created_at: 2026-12-19T21:21:14.085Z
---

## Summary

Reviewed `git diff main...cc33ce1b230258428e37bfdb7a7a3d0f45ec1b08` against `.atelier/items/lor-qk2q/item.md` and `lor-r2pv/1-ntqd.2`, inspected `LiveBody` in `src/routes/notes.tsx`, `src/components/NoteEditor.tsx`, `src/shared/merge.ts`, `src/server/functions/memory.ts`, `tests/notes-reread.browser.mjs`, `tests/topic-client.browser.mjs`, `docs/topic-writer.md`, and the submitted evidence under `/tmp/lor-qk2q.0TNu5l/verification.json`.

Independently ran the verification commands serially against the two supplied pre-migrated fictional databases (`topic_source_test` and `topic_rebuild_test` via `/tmp/os-routing.6wpTxXxx/pg-socket`, `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, `LOR_TEST_SKIP_BOOT=1`, no migrations or builds):
- `pnpm test:topic-writer`: 25/25 passed.
- `pnpm test:topic-memory`: 21/21 passed.
- `pnpm test -- --maxWorkers=1`: 425/425 passed (47 test files).
- `pnpm typecheck`, `node --check tests/notes-reread.browser.mjs`, `git diff --check main...cc33ce1b230258428e37bfdb7a7a3d0f45ec1b08`, and `atelier check`: all passed.
- Exercised the real Notes editor end to end on loopback `http://127.0.0.1:3983` (`scripts/topic-client-trial.ts` + `scripts/topic-vite.config.ts`) in isolated headless Chrome via `playwright-core` with all non-loopback requests aborted:
  - `runTopicBrowserTrial()` passed (`retainedAmend` `[6, 4, 1]`, `finalHistory` `[9, 8, 7, 4, 1]`, exact drafts preserved on lost reply and conflict).
  - `runNotesRereadTrial()` passed all seven case groups with exact CodeMirror and persisted body agreement (`finalVersion: 22`, `exactMatch: true`).
  - Added four adversarial probes in the real browser: verified that a delayed focus read returning the editor's own newly committed head before `savePageFn` replies is ignored by `readGeneration` so newer typing saves cleanly without self-conflict; verified focus after a pre-publish save refusal does not auto-retry; and reproduced two edge-case findings recorded below.
  - Temporarily moved only the disposable Git directory aside and ran `runDisconnectedDraftTrial()` (`passed: true`), then restored it and clicked "Try saving again" (saved exact draft cleanly at v28 with zero page errors).
  - Stopped the rehearsal server and ran `scripts/topic-client-trial.ts reverse`, returning the latest rows to the ordinary writer and verifying `topic_source_test` (2 fictional pages, no `lor_topic_trial` schema) and `topic_rebuild_test` (0 pages, no `lor_topic_trial` schema).

Limits: Vite loopback rehearsal only; no production asset build, Android, migrations, live/personal data, push, merge, or delegation.

### Size

- **Complexity:** low — adds a single `readGeneration` ref (9 lines in `src/routes/notes.tsx`) with no new UI, API, or persistence moving parts, plus the focused browser regression module and rehearsal doc step.
- **Value:** high — resolves `lor-r2pv/1-ntqd.2` before a file editor shares the same Notes controls, keeping late focus and manual rereads from replacing newer saves, bases, refusals, or clashes.
- **Risk of merging it:** low — tightly bounded to `LiveBody` in `src/routes/notes.tsx`, preserves autosave, merge, conflict, and navigation paths, and is verified against the real CodeMirror editor and topic writer.

The change is proportional to the goal and every Done when line holds.

## Finding 1: Useful: Typing during an in-flight save that fails leaves the debounce timer armed and auto-retries the uncertain save

Recommendation: defer

In `src/routes/notes.tsx`, `NoteEditor`'s `onChange` handler (lines 713–717) always calls `schedule()` even while `inflight.current` is set, and `write()`'s `catch` path (lines 613–624) sets `state` to `"error"` without clearing `timer.current`.

Reproduced in the real Notes browser: hold `savePageFn` after server commit, type a newer line while the save is in flight (`onChange` switches status to `"Not saved yet"` and arms the 1200ms timer), then drop the save reply (`Not saved. Fictional in-flight lost reply`). With no further user input or focus event, 1.2s later the leftover timer automatically fires a second `savePageFn` (`postsRightAfterFailure: 1` -> `postsAfter1800ms: 2`), clearing the refusal banner and colliding with the user's own committed save to open a spurious `"Settle the clash"` dialog ("Someone else changed this page while you were writing"). The exact draft is still preserved, and this behavior is pre-existing on `main` (not caused or worsened by `lor-qk2q`), so it does not block merge, though clearing `timer.current` in `write()`'s error path (or deferring `schedule()` while `inflight.current` is active) would eliminate the unprompted retry.

## Finding 2: Useful: Early-return clean `save()` does not advance `readGeneration`, allowing a late reread error to replace `Saved`

Recommendation: defer

In `src/routes/notes.tsx`, `save()` (lines 627–637) returns early when `current.current === saved.current` and calls `setState("saved")` without incrementing `readGeneration.current`.

Reproduced in the real Notes browser: edit the page, trigger a focus reread whose `pageHeadFn` is held and will fail, revert the text byte-for-byte back to `saved.current`, and trigger `Save now` (or wait for autosave) so the editor shows `Saved`. When the held `pageHeadFn` then rejects, `generation === readGeneration.current` still holds, replacing `Saved` with `Not saved. Fictional revert focus refusal` on a clean page. No data is lost and the trigger is narrow (reverting byte-for-byte during a failing slow reread), so this is fine to defer and tighten with `readGeneration.current++` on that early return.
