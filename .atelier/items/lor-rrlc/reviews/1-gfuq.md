---
schema: atelier.review
schema_version: 3
round: 1
commit: 9ac3e66a254ed07fc9f904cb32ec680faac1357e
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Ab63f0e4d-79d0-4756-a97b-824f9b343c29
model: null
verdict: approve
created_at: 2026-12-20T04:44:04.595Z
---

## Summary

Reviewed `main...9ac3e66a254ed07fc9f904cb32ec680faac1357e` against `main` (no overlaid mission branch) across all 5 changed files (`src/routes/notes.tsx`, `docs/mixed-page-writer.md`, `tests/mixed-page-writer/notes-stale.browser.mjs`, `tests/mixed-page-writer/notes-stale.playwright.mjs`, and `.atelier/items/lor-rrlc/item.md`).

### Size

- **Complexity:** low — isolates `savePageFn` from the follow-up `pageHeadFn` in `LiveBody` (`src/routes/notes.tsx`) and adds a single `comparison` ref alongside isolated browser regression scripts and repeat docs, with no new subsystem or cross-module contract.
- **Value:** medium — fixes a real recovery snag in the active Notes editor where a head-read failure after a definite `stale-base` refusal latched the refused write as uncertain, blocking further-edit autosave and reread comparisons.
- **Risk of merging it:** low — confined to `LiveBody`, synthetic browser regression files, and docs; Review editor, normal serving setup, installed settings, ownership, schema, and backup behavior are untouched.

Value outweighs cost; no shrink or rejection warranted.

### What was checked and how

- **Code & state-machine audit (`src/routes/notes.tsx`, `src/shared/merge.ts`, `src/server/memory/notes.ts`, `src/server/memory/pages.ts`):**
  - Verified that only a thrown `savePageFn` or `{ status: "pending" }` latches `attempt.current`; `{ status: "refused", code: "stale-base" }` clears `attempt.current` and records `comparison.current ??= input.body` before calling `pageHeadFn` in its own `try/catch`.
  - Verified `comparison.current` uses nullish checks (`!== null`, `??=`, `??`) so empty-string drafts are handled cleanly, is cleared on `mergeWith` (when `head.version > base.current`) and on `saved`, and keeps `pending()` / `useBlocker` / `enableBeforeUnload` active and `save()` redirecting to `reread()` when an undo matches `saved.current`.
  - Verified non-stale refusals (such as `topic-writer-unavailable`) leave `attempt.current` unchanged (null on fresh saves, preserved with exact `{ slug, base, body, operationId }` on retries of lost replies or pending publications).
  - Confirmed Review editor, serving config, settings, ownership, schema, and backups have zero changes in `git diff --stat main...9ac3e66a254ed07fc9f904cb32ec680faac1357e`.
- **Automated validation (serially, isolated local `wiki_coord_*` test databases via `PGHOST=/tmp/os-routing.6wpTxXxx/ordinary-pg/socket` with `LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1`):**
  - `git diff --check main...9ac3e66a254ed07fc9f904cb32ec680faac1357e`: passed.
  - `pnpm typecheck`: passed (`tsc --noEmit`).
  - `pnpm test --maxWorkers=1 --no-file-parallelism`: 48 files, 442 tests passed.
  - `pnpm test:mixed-page-writer`: 3 files, 37 tests passed (including interrupted publisher boundaries and exact receipt replay for both Git-backed groups).
- **Isolated browser trial (dedicated `scripts/mixed-vite.config.ts` on `127.0.0.1:3985` with disposable `/tmp/lor-mixed-ui-rrlc-review-1`, isolated headless Chromium via `playwright-core/index.mjs`, service workers blocked, non-fixture origins aborted; server stopped and fixture directory deleted afterward):**
  - `node tests/mixed-page-writer/notes-stale.playwright.mjs`: all 26 cases passed — `notes/control` (8), `topics/airship` (9), `days/2026-12-01` (9).
  - Ran 3 additional adversarial probes against mounted `topics/airship`: (1) undo back to previous base *after* the failed head read (autosave calls `reread()` and opens clash without calling `savePageFn`), (2) repeated failed head reads during navigation attempts (navigation remains blocked across consecutive failures until clash opens and is settled), and (3) a lost reply that never reached the server whose retry returns `stale-base` followed by a failed head read (releases `attempt.current`, retains `comparison.current`, and protects the undo on subsequent reread without resending the stale retry). Also inspected the seroval wire payload of `savePageFn` to verify that `"s":<version>` in `notes-stale.browser.mjs:186` genuinely checks the returned version field.

### Limitations

- As documented in `docs/mixed-page-writer.md`, the browser trial's `pending` branch is exercised by rewriting a real durable `saved` response's wire status to `pending`; genuine mid-publication interruptions are verified in `tests/mixed-page-writer/clients.test.ts` (`pnpm test:mixed-page-writer`) rather than in-browser.
- Did not run production builds, live services, `test:mixed-page-recovery`, or non-mixed writer suites (`test:topic-writer`, `test:dated-writer`, `test:page-archive`, `test:topic-memory`) since no server writer, schema, or archive code changed.

## Finding 1: Useful: `notes-stale.playwright.mjs` fails when `LOR_PLAYWRIGHT_MODULE` points to Playwright's CommonJS `index.js`

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: Fixed in e8d7575e. The stale-save trial accepts Chromium from either Playwright entry.

In `tests/mixed-page-writer/notes-stale.playwright.mjs:19-22`, the runner loads Playwright with:

```js
const modulePath = process.env.LOR_PLAYWRIGHT_MODULE;
assert(modulePath && path.isAbsolute(modulePath), 'set LOR_PLAYWRIGHT_MODULE to the installed Playwright module');
const { chromium } = await import(pathToFileURL(modulePath).href);
```

When following `docs/mixed-page-writer.md:258-262` ("the absolute path to the installed Playwright entry module") using `require.resolve('playwright-core')`, Node resolves `.../playwright-core/index.js` (CommonJS). Dynamically `import()`-ing that CJS wrapper in ESM puts `chromium` on `.default.chromium`, so destructuring `{ chromium }` leaves it `undefined` and throws `TypeError: Cannot read properties of undefined (reading 'launch')` unless the caller specifically passes `.../playwright-core/index.mjs`. Falling back with `const mod = await import(pathToFileURL(modulePath).href); const chromium = mod.chromium ?? mod.default?.chromium;` (or mentioning `index.mjs` in the repeat docs) would accept either entry file.
