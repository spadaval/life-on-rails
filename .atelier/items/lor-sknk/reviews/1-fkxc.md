---
schema: atelier.review
schema_version: 3
round: 1
commit: a7484e9b85c6063373b8f03b6813dc63996100fd
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A6c52d09c-c0fa-4f1d-8bfb-e40011c7a84a
model: null
verdict: changes
created_at: 2026-12-19T23:47:21.275Z
---

## Summary

Reviewed `main...a7484e9b85c6063373b8f03b6813dc63996100fd` against the item checklist, `decisions.md`, and the separate `lor-pyzf` changes on `main` (`scripts/lor-journal.ts` and `datedGuardsEnabled`).

Verified serially with `LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1` on the assigned disposable pre-migrated databases (no migrations, no production bundle build, no live systems):

- `pnpm typecheck`, `git diff --check main...a7484e9b85c6063373b8f03b6813dc63996100fd`, and `atelier check`: passed.
- `pnpm test:dated-writer` (72/72), `pnpm test:topic-writer` (27/27), `pnpm test:topic-memory` (21/21), and `pnpm test --maxWorkers=1 --no-file-parallelism` (425/425): passed.
- Targeted API, direct-handler, and `boot()` probes on synthetic data covering malformed dated slugs, secondary-pool guard refusals, strictness on `POST /api/v1/pages`, outage behavior for unrelated pages, and wrong dated settings at boot.
- Headless Chromium (`playwright-core`) trials against `tests/dated-writer/browser-fixture.ts` on `127.0.0.1:3979` covering Review lost first-create replies (with concurrent edits and later typing), Review stale comparison/base recovery, Review pre-publish outage refusals, Notes file-session/draft refusal and `lor-journal review <slug>` guidance, CodeMirror mounted-draft preservation across disconnect/focus, imported `"the file editor"` attribution, Today past-day unavailable state, and unrelated-page access during dated outages.

Not checked in this review: the boat production bundle (`pnpm build` / `scripts/serve.mjs`) and the separate `pnpm test:db` suite (only two Review return-shape assertions changed in `tests/db/review.test.ts`).

### Size

- **Complexity:** high — wires a Git-backed dated-page publisher across startup, lazy request routing, API/CLI creates, Today, Review, and Notes with outage and draft-preservation contracts.
- **Value:** high — the mission outcome requires ordinary clients (`lor`, Today, Review, Notes) to safely serve and edit daily/weekly Markdown originals while keeping briefs and unrelated pages independent.
- **Risk of merging it:** high — pre-publish refusals and base-reconciliation in Review can publish stale bytes or drop a reverted draft, wrong dated settings without an explicit `DATABASE_URL` crash boot, and dated outages block unrelated pages in Notes.

The value warrants the scope (no shrink or reject), but the four `fix now` findings below need to be resolved before merge.

## Finding 1: Important: Dated outages block unrelated pages in Notes and report them as missing

Recommendation: fix now

`decisions.md` requires serving unrelated pages independently while explicitly reporting the dated subset unavailable. During a dated storage outage (disconnected vault, bad dated settings, or active dated DB with missing settings), `GET /api/v1/pages/notes/control` succeeds with `200`, but opening `/notes?slug=notes/control` (or any other unrelated page such as `briefs/YYYY-MM-DD`, `me`, or `agent`) in the Notebook UI fails completely and misleads the user.

Locations:

- `src/server/memory/notes.ts:10-48` (`getNotes` wraps both the page index and the requested `data.slug` read in one `withPageRead(db, ...)` with `slug` omitted)
- `src/server/functions/memory.ts:23-31` (`getNotesFn` catches `Refused` and returns `{ unavailable, pages: [], page: null, layout: null, filesEnabled: false }`)
- `src/routes/notes.tsx:51-53, 92-93, 283-290` (`PagesView` renders `0 pages in LoR`, `Could not find <slug>. All notes`, and `Your first note will appear here.`)

Reproduction:

1. Start `tests/dated-writer/browser-fixture.ts serve` on `127.0.0.1:3979` with an activated synthetic vault containing `days/2026-12-01`, `notes/control`, and `briefs/2026-12-01`.
2. Disconnect the vault (`rename(repo, repo + "-offline")`).
3. Verify `GET /api/v1/pages/notes/control` returns `200`, while `getNotes(sql, { slug: "notes/control" })` rejects with `Refused("topic-writer-unavailable", "the topic store could not be verified")`.
4. Open `http://127.0.0.1:3979/notes?slug=notes%2Fcontrol` in a fresh tab: the page renders `Dated pages unavailable...`, `0 pages in LoR`, and `Could not find notes/control. All notes`, with none of `notes/control`'s content. Opening `/notes?slug=days%2F2026-12-01` fresh during the outage likewise renders `Could not find days/2026-12-01. All notes` underneath the unavailable notice.

When dated verification refuses, `getNotesFn` / `getNotes` should still serve non-dated pages and any requested non-dated `data.slug` alongside `unavailable`, while excluding dated pages; and `src/routes/notes.tsx:284` should not claim `Could not find <slug>` for a dated slug when `loaded.unavailable` is set.

## Finding 2: Important: Wrong or partial dated settings crash server startup when `DATABASE_URL` is implicit

Recommendation: fix now

`src/server/boot.ts:21-24` exits the entire server process with code `1` whenever *any* of `LOR_DATED_MODE`, `LOR_DATED_REPOSITORY`, or `LOR_DATED_PREFIX` is non-empty and `process.env.DATABASE_URL` is unset:

```ts
if ((env.LOR_DATED_MODE || env.LOR_DATED_REPOSITORY || env.LOR_DATED_PREFIX) && !process.env.DATABASE_URL) {
  log("error", "dated serving requires an explicit DATABASE_URL");
  process.exit(1);
}
```

On an installation that relies on `src/server/env.ts:22`'s default `DATABASE_URL`, a wrong or partial dated setting (such as `LOR_DATED_MODE=off` or `LOR_DATED_PREFIX=Journal`, or enabling `LOR_DATED_MODE=git` while omitting `DATABASE_URL`) terminates the server instead of refusing only dated access. That breaks briefs, Today, phone, wall display, and unrelated pages — contradicting `docs/dated-writer.md:284` ("A failed dated open does not stop independent brief or unrelated page reads") and the inconsistent behavior when `DATABASE_URL` *is* set (`boot.ts:32-35` catches bad dated settings and keeps the server up).

Additionally, `docs/dated-writer.md:335-336` states that the boot worker tests partial settings, but `tests/dated-writer/clients.test.ts:238-252` only passes `configured: boolean` (all three set or all three empty) and never exercises partial/wrong settings or missing `DATABASE_URL` through `boot()`.

Locations:

- `src/server/boot.ts:21-24, 32-35`
- `src/server/memory/datedServing.ts:17-23`
- `tests/dated-writer/clients.test.ts:238-252, 278-287`
- `docs/dated-writer.md:284, 335-336`

Reproduction:

1. Run `LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_RUN_JOBS=1 LOR_DATED_MODE=off node --import tsx -e "(async () => { const { boot } = await import('./src/server/boot.js'); boot(); await globalThis.__lorReady; })()"` with `DATABASE_URL` unset.
2. Process exits with code `1` and stderr `{"level":"error","msg":"dated serving requires an explicit DATABASE_URL"}` before the app can serve briefs or unrelated pages. With `DATABASE_URL` set and `LOR_DATED_MODE=off`, `serving-worker.ts` exits `0`, logs the error, refuses dated reads, and serves `notes/control`.

Let `boot()` complete ordinary database startup and rely on `initializePageWriter(sql)` -> `initializeDatedServing()` (which already refuses `!process.env.DATABASE_URL` before touching the pool or vault) inside the non-fatal `try/catch`, and add boot-worker coverage for partial/wrong dated settings.

## Finding 3: Important: Review keeps a stale save payload after pre-publish refusals and can drop a reverted draft after Compare

Recommendation: fix now

`WeekNote` in `src/routes/review.tsx` has two draft-integrity bugs under normal retry and conflict flows:

1. **Pre-publish refusals leave `attempt.current` pinned to old text (`src/routes/review.tsx:505-516`):**
   `attempt.current` is cleared on error only when the message matches `/not \d+|stale|exists|session|draft/` (`review.tsx:515`). A pre-publish refusal such as `topic-writer-unavailable` (`"the topic store could not be verified"`, `"dated writer configuration or storage is unavailable"`) or `file-unverified` (`"published file is missing; inspect files-status and explicitly resolve"`) does not match that regex, so `attempt.current` stays stuck on the pre-refusal text. If the user then edits the note and saves after storage reconnects, Review publishes the *old* text instead of the current textarea and displays the green notice `"Saved the week's note."` while the user's edited text remains unsaved. (On a genuine lost reply where the user typed a second draft before retrying, retry #1 also displays `"Saved the week's note."` even though `body !== request.body` and the second draft is still unsaved.)
2. **`Use this version as base` loses a draft matching the previous saved base (`src/routes/review.tsx:461, 464-468, 493`):**
   `dirty` is now `body !== saved.current`, and clicking `Use this version as base` (`review.tsx:493`) calls `setBase(comparison.version)` without updating `saved.current` to `comparison.body`. If the user hits a stale refusal against a competing v2, edits/reverts their textarea back to their original v1 text (matching `saved.current`), and clicks `Use this version as base`, `dirty` evaluates to `false`, `Save note` disables, and the next focus/invalidation overwrites the textarea with v2.

Locations:

- `src/routes/review.tsx:461, 464-468, 493, 505-516`

Reproductions (Playwright against `tests/dated-writer/browser-fixture.ts` on `127.0.0.1:3979`):

1. Open `/review?week=2021-01-11`, type `"Old mistake before disconnect"`, rename the vault offline, click `Save note` -> error `"the topic store could not be verified"`. Edit textarea to `"Corrected draft"`, rename the vault back, click `Save note` -> `GET /api/v1/pages/weeks/2021-w02` returns `"Old mistake before disconnect"`, UI shows `"Saved the week's note."`, and textarea still holds `"Corrected draft"`.
2. On `weeks/2021-w01` at v1 (`"Draft 1"`), publish competing v2 (`"Agent v2"`), hit stale refusal, click `Compare current note`, set textarea to `"Draft 1"`, click `Use this version as base`, then dispatch window `focus` -> textarea is silently overwritten with `"Agent v2"` and `Save note` is disabled.

Clear `attempt.current` on explicit pre-publish server refusals (preserving it only for unknown-outcome transport errors and `publication-pending`), distinguish the notice when a retry confirmed only an earlier draft (`body !== request.body`), and set `saved.current = comparison.body` when clicking `Use this version as base`.

## Finding 4: Important: Malformed dated slugs and dated SQL guard refusals return HTTP 500 instead of clean refusals

Recommendation: fix now

Two gaps between `pages.ts` and `lor_dated_writer.guard()` leak raw PostgreSQL `55000` errors as HTTP `500 server-error` (CLI exit `1`):

1. `datedServing.ts:28` registers the writer with `validDatedSlug`, while the database trigger `lor_dated_writer.guard()` (`scripts/page-writer-core.ts:114`) guards all `days/%` and `weeks/%` rows. When dated mode is active and a client calls `POST /api/v1/pages` (or `lor page create` / Notes `New note`) with an invalid calendar date or ISO week such as `days/2026-02-30` or `weeks/2025-w53` (without `operation_id`), `selectedPageWriter` returns `undefined`, `createPage` falls through to SQL `createPageRow`, and the trigger raises SQLSTATE `55000: enrolled page requires the Git writer`, which `createPageRow` does not catch.
2. `src/server/memory/pages.ts:266` translates SQLSTATE `55000` to `Refused("topic-writer-unavailable")` only when `err.message === "enrolled topic requires the Git writer"`, missing the dated trigger's message `"enrolled page requires the Git writer"` (`scripts/page-writer-core.ts:121`). Any unconfigured or secondary-pool `updatePage` / `createPage` reaching the dated SQL guard throws an unhandled `PostgresError` instead of `Refused("topic-writer-unavailable")`.

Locations:

- `src/server/memory/pages.ts:133-152, 263-270`
- `scripts/page-writer-core.ts:114, 121`

Reproductions (against synthetic `dated_source_test` with dated mode active):

1. `POST /api/v1/pages` with `slug: "days/2026-02-30"` or `slug: "weeks/2025-w53"` returns HTTP `500 {"error":{"code":"server-error","message":"enrolled page requires the Git writer"}}`.
2. Calling `updatePage(otherPool, { slug: "days/2026-12-01", base: 1, body: "bypass", via: "agent", sourceRef: "probe" })` throws uncaught `PostgresError { code: "55000", message: "enrolled page requires the Git writer" }`.

Reject malformed `days/*` and `weeks/*` slugs cleanly before SQL insert (or via a `BadInput`/`Refused` check when dated ownership is active), and translate SQLSTATE `55000` for both `"enrolled topic requires the Git writer"` and `"enrolled page requires the Git writer"` in both `createPageRow` and `updatePage`.

## Finding 5: Useful: `POST /api/v1/pages` does not use strict schema validation in dated mode

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: 108c5058 checks dated creates strictly and still accepts the documented legacy mail_id field.

`PUT /api/v1/pages/:slug` (`src/server/api/v1.ts:207`) switches to `UpdatePage.strict()` when `selectedPageWriter` is active so misspelled keys like `operationId` are rejected with `400 bad-input` instead of silently turning an identified write into an unidentified one. `POST /api/v1/pages` (`src/server/api/v1.ts:180`) always uses non-strict `CreatePage.parse(body)`.

Reproduction: sending `POST /api/v1/pages` for `days/2026-12-02` with `operationId: "op-typo"` (instead of `operation_id`) returns `200` after silently stripping `operationId`, recording no receipt; an identical retry then returns `409 page-exists` instead of `409 already-published`.

Apply `CreatePage.strict()` when `selectedPageWriter(sql, slug)` is active (matching `PUT /pages/:slug`).
