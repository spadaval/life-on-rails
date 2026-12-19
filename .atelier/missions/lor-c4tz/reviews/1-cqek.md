---
schema: atelier.review
schema_version: 3
round: 1
commit: 9bb200329056224e24e72008f48d4d91069aaf47
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A6d42c79e-6143-4b2e-a4b7-d7227e0770a3
model: null
verdict: changes
created_at: 2026-12-19T19:47:57.821Z
---

## Summary

Reviewed the plan of `lor-c4tz` at snapshot `9bb200329056224e24e72008f48d4d91069aaf47` (`mission.md`, `decisions.md`, `lor-a27b/item.md`, and `lor-r2pv/item.md`) against the existing page store (`src/server/memory/pages.ts`), API/CLI (`src/server/api/v1.ts`, `cli/lor.mjs`), Notebook editor and server functions (`src/routes/notes.tsx`, `src/server/functions/memory.ts`), search/changes/context readers (`src/server/memory/search.ts`, `src/server/memory/changes.ts`, `src/server/memory/context.ts`), boot/server entry (`src/server/boot.ts`, `src/server.ts`), database schema and test harnesses (`src/db/schema.ts`, `scripts/page-archive.ts`, `tests/db/setup.ts`, `tests/notebook-capture.browser.mjs`, `scripts/ui-check.mjs`). I did not read any other round-1 review before recording this verdict. No builds, live data, or runtime commands were executed.

The overall direction and two-item split (`lor-a27b` core Git-first writer/recovery/reversal, then `lor-r2pv` client and browser parity) fit the mission's Outcome well and stay proportionate to the goal. Three `Important` contract gaps need to be pinned down in the plan before implementation starts so `lor-a27b` and `lor-r2pv` agree on durability, freshness, and rebuild semantics.

- **Complexity:** high — introduces a new Git-first commit-point protocol, cross-process database write guard, crash recovery, idempotency ledger, rebuild, and reversal contract shared across two items and multiple clients.
- **Value:** high — directly answers whether LoR authors and clients can operate through a reversible Git-backed writer and interrupted saves, which the offline archive in `lor-v6f3` could not prove.
- **Risk of merging it:** medium — the trial stays opt-in and test-only by default, but the unspecified contracts below would allow silent double-appends after crashes, stale reads after in-process DB failures, or rework between `lor-a27b` and `lor-r2pv`.

## Finding 1: Important: Operation-ID durability in Git and the API/CLI wire contract are unspecified

Recommendation: fix now

`decisions.md` requires a stable operation ID for the trial writer, returning the prior outcome (or an explicit prior-commit result) on retry, refusing changed input under the same ID, and refusing `append` without an ID on an enrolled page, while surviving a kill between `git update-ref` and SQL `COMMIT` ("A post-publication error must never invite a second append"). `lor-r2pv` also requires exercising `append` with a stable ID through the existing page API and CLI (`PUT /api/v1/pages/:slug` and `cli/lor.mjs page update`) while leaving existing behavior unchanged by default.

Two pieces of this contract are missing from the plan:

1. **Git-side durability across commits:** `decisions.md` only specifies Git metadata "sufficient to reconstruct the current row and retained history." If operation IDs are stored only in PostgreSQL, a process kill after `git update-ref` and before SQL `COMMIT` rolls back the DB transaction and erases the operation ID, causing a retried append after restart to append a second time (violating `lor-a27b` Ready for review bullet 4). Likewise, if only the tip commit records an operation ID, an intervening edit by another editor before the lost append retries would miss the prior ID and append twice.
2. **API/CLI contract and ownership:** `UpdatePageInput` (`src/server/memory/pages.ts:182-195`), `ApiRequest` and `UpdatePage` (`src/server/api/v1.ts:46-51,191-218`, where headers are not even passed into route handlers), and `cli/lor.mjs` (`cli/lor.mjs:288-294`) have no operation-ID field, header, or flag. Furthermore, `cli/lor.mjs:529-538` assumes every non-GET `/pages` response has `page.slug`, `page.version`, and `page.head_version` (or top-level equivalents), so returning a differently shaped "explicit prior-commit result" would produce broken CLI output. Neither `lor-a27b` nor `lor-r2pv` states which item owns adding the optional operation-ID parameter, how it behaves when the trial is disabled or the page is unenrolled, whether `dryRun`/no-op requests are excluded from consuming an ID, or the HTTP status / CLI exit code for replay vs mismatched-ID vs missing-ID-on-enrolled-append.

Fix: Specify in `decisions.md` and the two items: (a) persisting a durable operation-ID ledger (ID, canonical request digest, and resulting `UpdateResult` summary) inside the published Git metadata across commits, rehydrated on reconcile/rebuild and never recorded by `dryRun`; and (b) the exact optional operation-ID wire contract across `UpdatePageInput`, `PUT /api/v1/pages/:slug`, and `cli/lor.mjs page update` (owner item, `cli/lor.mjs`-compatible replay response shape, HTTP 409 / exit 6 refusals for ID mismatch and ID-less enrolled append, and unchanged default/unenrolled behavior).

## Finding 2: Important: Stale-view prevention only covers process restart and leaves in-process failures, Vite/handler startup, and disconnected reads unspecified

Recommendation: fix now

`decisions.md` states: "On restart resolve an unfinished publication before the rehearsal serves a request. Do not claim a stale view is fresh." Every existing reader (`readPage`, `listPages`, `searchPages`, `pageHistory`, `pageAuthors` in `src/server/memory/pages.ts`; `getNotesFn` in `src/server/functions/memory.ts:27-30`; `search` in `src/server/memory/search.ts:76-86`; `getChanges` in `src/server/memory/changes.ts:62-68`; `getContext` in `src/server/memory/context.ts:48-82`) queries PostgreSQL directly.

This leaves three concrete gaps in normal rehearsal paths:

1. **In-process post-publication DB failure:** If `git update-ref` succeeds in a running server and the subsequent SQL `COMMIT` fails without terminating the process (connection reset, serialization error, or injected failure), restart-only reconciliation never runs and the next request reads the stale pre-commit PostgreSQL view as fresh.
2. **Startup hook mismatch with the repo's test servers:** `src/server/boot.ts:32-34` makes `boot()` a no-op unless `LOR_RUN_JOBS === "1"`, and `src/server.ts:10-16` does not await `globalThis.__lorReady` on `fetch`. The repo's build-free browser harness (`tests/notebook-capture.browser.mjs:23-40,56`) runs Vite with `LOR_RUN_JOBS: ""`, and direct Vitest handler tests bypass `scripts/serve.mjs` altogether. Wiring startup reconciliation only into `boot()` would skip it during `lor-r2pv`'s restart verification.
3. **Disconnected-writer read policy:** `lor-r2pv` bullet 3 tests a disconnected writer, where writes must clearly refuse before DB mutation, but the plan does not state whether enrolled reads must fail closed when Git is unreachable (since freshness against Git cannot be verified) or continue reading the last committed DB view with an explicit documented limit (and similarly for unconfigured direct-SQL readers during a crash-to-restart window).

Fix: Update `decisions.md`, `lor-a27b`, and `lor-r2pv` to require (1) gating enrolled-mode readiness/reconciliation on server/request entry in all rehearsal modes (including Vite dev and direct handler calls, not only `boot()` under `LOR_RUN_JOBS=1`), (2) immediate reconciliation or a fail-closed dirty flag after any in-process post-publication SQL failure so a running server never serves a stale view, and (3) an explicit read policy when Git is disconnected or read by an unconfigured process.

## Finding 3: Important: Rebuild preconditions conflict between an empty test copy (`lor-a27b`) and cross-group link verification (`lor-r2pv`)

Recommendation: fix now

`decisions.md` enrolls only existing unbound non-digest `topics/…` pages ("Leave other pages, including linked targets, under the old writer") and says to "Demonstrate a rebuild from Git even if the enrolled rows are missing from an empty test copy." `lor-a27b` bullet 5 says to "Rebuild from the published Git objects into a clean test copy," while `lor-r2pv` bullet 1 requires an enrolled page with "links both to and from a page outside the group" and comparing "link targets ... before and after an edit, restart, rebuild and reversal."

In `src/server/functions/memory.ts:31-33,48-49`, `links`, `backlinks`, and `missing` are derived from all rows present in `page`. Because the trial's private Git ref contains only enrolled pages (unlike `scripts/page-archive.ts:272-273`, whose `restoreArchive` refuses any non-empty `page` or `page_version` table, including the four seeded pages from `src/db/seed.ts`), implementing rebuild with an empty-table precondition would prevent `lor-r2pv` from verifying cross-group `links` and `backlinks` after rebuild (outgoing links to non-enrolled targets would turn into `missing`, and incoming `backlinks` would disappear).

Fix: Specify rebuild in `decisions.md` and `lor-a27b` as scoped to the enrolled group: refuse if any enrolled page ID or slug already exists in the target test copy, insert all enrolled `page`/`page_version` rows and control/guard state in one transaction, and leave any unrelated/seeded rows untouched (or succeed on an empty table). Have `lor-a27b` verify rebuild into an empty test copy and `lor-r2pv` verify rebuild into a copy containing the non-enrolled linked pages so cross-group `links` and `backlinks` match exactly.

## Finding 4: Useful: Editor conflict reread relies on exact stale-base wording, and test-only triggers need isolation from shared `life_on_rails_test`

Recommendation: defer

1. `LiveBody` in `src/routes/notes.tsx:591` detects stale-base conflicts solely by matching `/is at version/.test(err.message)` before calling `pageHeadFn` and opening `<Clash>`. If the trial writer emits differently worded stale-base or ref-race conflict errors, `LiveBody` falls into `state = "error"`, which only renders `"Try saving again"` (`src/routes/notes.tsx:661`) rather than a reread/merge path (`lor-r2pv` bullet 2). Similarly, `setInDigestFn` (`src/routes/notes.tsx:434`) displays `err.message` in `<Notice>`, so blocking enrolled `in_digest` changes only at the PostgreSQL trigger without a store-level `Refused` check in `setInDigest` would surface raw SQL/500 errors to the editor.
2. `tests/db/setup.ts:13-15` truncates all `public` tables in `LOR_TEST_DATABASE_URL` (`life_on_rails_test`), and `scripts/ui-check.mjs:85` and `tests/notebook-capture.browser.mjs:22` also target `life_on_rails_test`. Installing persistent write-guard/truncate triggers on `life_on_rails_test` risks breaking subsequent `pnpm test:db` runs if a test aborts before reversal.

Fix: Keep `updatePage`'s exact `Refused("stale-base", "... is at version ...")` message format (or widen `src/routes/notes.tsx:591` conflict handling) and guard enrolled pages in `setInDigest` with `Refused` in front of the DB trigger. Run rehearsal tests and browser checks against a dedicated disposable `*_test` database (not shared `life_on_rails_test`), and ensure reversal/teardown cleanly removes test-only guard triggers.
