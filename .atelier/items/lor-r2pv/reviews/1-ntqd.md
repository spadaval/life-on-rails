---
schema: atelier.review
schema_version: 3
round: 1
commit: 443919aad1582d401b30ba22d7fa78f409638020
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3Aeb0d40e4-9f0e-4b57-bc5e-e3b80a904e6a
model: null
verdict: approve
created_at: 2026-12-19T20:47:35.949Z
---

## Summary

Reviewed the full diff `main...443919aad1582d401b30ba22d7fa78f409638020` against `.atelier/items/lor-r2pv/item.md` and `.atelier/missions/lor-c4tz/decisions.md`, inspected the touched client, API, CLI, editor, reader, Vite rehearsal, and test code, and verified no normal startup path imports or registers a topic writer.

Independently ran the verification suites serially against the supplied pre-migrated fictional databases (`topic_source_test` and `topic_rebuild_test` on `/tmp/os-routing.6wpTxXxx/pg-socket`, no migrations, `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, `LOR_TEST_SKIP_BOOT=1`):
- `pnpm test:topic-writer`: 25/25 passed (`tests/topic-writer/clients.test.ts` and `tests/topic-writer/writer.test.ts`).
- `pnpm test:topic-memory`: 21/21 passed (`tests/db/memory.test.ts`).
- `pnpm test`: 425/425 passed (47 test files).
- `pnpm typecheck`, `git diff --check main...443919aad1582d401b30ba22d7fa78f409638020`, and `atelier check`: all passed.
- Reproduced the documented browser trial end to end on loopback `http://127.0.0.1:3983` using `scripts/topic-client-trial.ts`, `scripts/topic-vite.config.ts`, isolated Chromium via `playwright-core` with non-loopback requests aborted, and temporary directories outside the checkout:
  - `runTopicBrowserTrial()` passed (`retainedAmend` `[6, 4, 1]`, `finalHistory` `[9, 8, 7, 4, 1]`, exact drafts preserved on lost reply without retry and on stale-base conflict, change feed updated).
  - Moving the disposable Git directory aside and running `runDisconnectedDraftTrial()` passed (exact draft stayed mounted through refused save and focus reread); restoring the directory and clicking "Try saving again" saved the exact draft as v10 with zero page errors.
  - Stopped the trial server and ran `scripts/topic-client-trial.ts reverse`, returning the latest rows to the ordinary writer with trial guards removed and Git retained.

### Size

- **Complexity:** medium — adds a generic pool/slug writer registry (`src/server/memory/client.ts`), gates existing composite and page readers, wires `operation_id`/`--operation-id`, fixes dirty-focus draft retention in `src/routes/notes.tsx`, and adds an isolated Vite/browser rehearsal harness.
- **Value:** high — proves the existing API, CLI, editor, search, changes, and context paths stay consistent across enrollment, edits, restart, rebuild, failure, and reversal, and catches a real draft-loss bug on dirty focus when disconnected.
- **Risk of merging it:** low — normal startup registers no writer (the registry is an empty `WeakMap`), production paths keep legacy behavior unless `operation_id` is explicitly requested, and the editor change only makes dirty focus/save handling safer.

The change is proportional to the goal and every Done when line holds.

## Finding 1: Useful: `withPageRead` nests separate writer transactions, hiding uncommitted reconciliation from a second disjoint writer

Recommendation: defer

In `src/server/memory/client.ts` (`withPageRead`, lines 37-44), collection reads chain `entry.writer.read((fresh) => next(i + 1, fresh))` across all registered writers. Each writer opens its own transaction on its own connection pool. If a second disjoint writer (e.g. dated files) is later registered alongside `TopicWriter` and the first writer reconciles an unfinished Git publication inside its transaction before invoking `next`, the second writer's callback runs `reader(fresh)` on a separate connection that cannot see the first writer's uncommitted projection under `READ COMMITTED`.

Nothing breaks in `lor-r2pv` because only one `TopicWriter` can be registered against `lor_topic_trial` today, but this contract will need reconciliation committed before opening the next writer's read (or a shared connection/transaction) before a second disjoint writer is registered on the same pool.

## Finding 2: Useful: `LiveBody.reread()` does not serialize against `save()` or the autosave debounce timer

Recommendation: defer

In `src/routes/notes.tsx` (`reread`, lines 577-589, and `onFocus`, lines 662-675), `reread()` neither clears `timer.current` nor guards on `inflight.current` before and after `await pageHeadFn(...)`. If the user focuses the tab during the 1.2s autosave debounce window or clicks "Reread current page" immediately before "Try saving again", an in-flight `pageHeadFn` can settle while `write()` is in flight or just finished, overwriting `state` (`"saving"`/`"saved"` to `"unsaved"`/`"error"`) or updating `base`/`saved`/`current` concurrently with `write()`.

Because `save()` still sends its checked `base` and refuses if stale, this does not silently overwrite a competing edit in normal use, so it is safe to merge and tighten in follow-up work.

## Finding 3: Useful: `search()` gates on topic writers even when `input.in` excludes `"page"`

Recommendation: defer

In `src/server/memory/search.ts` (`search`, lines 51-58), every search call enters `withPageRead(db, ...)` before inspecting `input.in`. When the topic writer is disconnected, non-page searches such as `search(db, { q, in: ["intent"] })` (including `find()`'s actionable-intent check and `lor search ... --in intent,entity,obs`) refuse with `topic-writer-unavailable` even though they do not query `page`. Checking `kinds.includes("page")` before entering `withPageRead` would keep non-page operational searches available during a topic-store outage.
