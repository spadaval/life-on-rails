---
schema: atelier.review
schema_version: 3
round: 1
commit: 20e7fe1901c4db84176045307b48079ceb6bd100
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Af76731b4-0800-476c-8d7f-4cbac4fea4c7
model: null
verdict: approve
created_at: 2026-12-20T07:46:08.220Z
---

## Summary

Independently reviewed `lor-vvtl` round 1 at submission `20e7fe1901c4db84176045307b48079ceb6bd100` (`git diff main...20e7fe1901c4db84176045307b48079ceb6bd100`, commits `19ac2d3f`, `8ef6fec5`, `9b9fa315`, `20e7fe19`) against `.atelier/items/lor-vvtl/item.md`, `lor-jly1`, `lor-uwx6`, and the surrounding serving, Notes UI, writer, and backup code (`src/server/memory/pageWriteError.ts`, `src/server/memory/pages.ts`, `src/server/memory/notes.ts`, `src/server/memory/pageServing.ts`, `src/routes/notes.tsx`, `src/components/NoteEditor.tsx`, `src/server/api/v1.ts`, `scripts/page-writer-core.ts`, `docs/page-guard-recovery.md`, and the new/updated tests).

### Size

- **Complexity:** low — a single 24-line classifier in `src/server/memory/pageWriteError.ts` wired into existing write entry points in `src/server/memory/pages.ts`, plus focused tests and an operator runbook with no new state or guard/UI changes.
- **Value:** high — replaces raw PostgreSQL `42P01` failures on unrelated saves with an actionable, sanitized refusal that preserves the author's latest mounted draft and proves isolated recovery on a copy.
- **Risk of merging it:** low — translation is gated on SQLSTATE `42P01`, exact installed `control`/`member` relation message, and matching `PL/pgSQL function <schema>.guard()` context, leaving unrelated errors, guards, and ownership boundaries untouched.

The change is proportionate to its value and meets every goal and ready-for-review criterion.

### What was verified

- **Error translation:** `throwPageWriteError` matches only `42P01` for `(lor_topic_writer|lor_dated_writer).(control|member)` with matching `PL/pgSQL function <schema>.guard() line <n> at (IF|assignment)` context, preserves `55000` writer-guard translation, and rethrows all other SQL and application errors (`TypeError`, unrelated `42P01`, mismatched `where`, non-`Error`) untouched. Applied across `createPage`, `updatePage` (including `revertPage` and `takeBackVersion`), and `setInDigest` without exposing SQL, schema/table names, SQLSTATE, or filesystem paths. Healthy installed writers fail in `updatePageInTransaction` / `createPageInTransaction` before Git publication, so no commit or receipt is emitted on refusal.
- **Latest mounted draft retention:** `saveNote` converts `Refused("page-guard-damaged", ...)` to `{ status: "refused", code: "page-guard-damaged", message }` while rethrowing unexpected errors. `LiveBody` in `src/routes/notes.tsx` does not latch `attempt.current` on `"refused"`, does not rewrite the message in `pageSaveProblem`, and preserves the mounted CodeMirror instance and exact latest text typed while a refused save is in flight across refusal delivery, `focus` reread, manual retry, and blocked navigation.
- **Recovery boundaries:** All four damaged-table cases (`lor_topic_writer`/`lor_dated_writer` x `control`/`member`) keep all eight triggers enabled (`tgenabled='O'`), leave `public.page` and `public.page_version` untouched, keep reads available, remain distinct from missing-setting and marker-outage cases where healthy saves succeed, refuse a new backup of the damaged source while keeping the prior backup valid, restore offline into a distinct database and absent vault with source vault renamed and source SQL connections blocked, validate before serving, confirm both prior receipts, save each retained ordinary and healthy-writer draft exactly once, and leave the damaged source unmodified. `docs/page-guard-recovery.md` links resolve to existing headings and keep live replacement unauthorized.

### Checks executed

Ran serially in fresh private temporary `HOME` directories with `PATH=/home/supadava/.local/opt/node-v22.20.0-linux-x64/bin:/usr/lib/postgresql/18/bin:/usr/bin:/bin`, `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, `LOR_TEST_SKIP_BOOT=1`, and the exclusive PG18 socket (`/tmp/os-routing.6wpTxXxx/ordinary-pg/socket`) and synthetic databases (`wiki_catalog_source_test`, `wiki_catalog_recovery_test`, `wiki_catalog_backup_test`):

- `git diff --check main...20e7fe1901c4db84176045307b48079ceb6bd100`: passed.
- `node node_modules/typescript/bin/tsc --noEmit`: passed.
- `node node_modules/vitest/vitest.mjs run tests/page-write-error.test.ts`: 3/3 passed.
- `node node_modules/vitest/vitest.mjs run --config vitest.installed-page-serving.config.ts`: 38/38 passed.
- `node node_modules/vitest/vitest.mjs run --config vitest.page-backup.config.ts`: 53/53 passed.
- `node node_modules/vitest/vitest.mjs run --config vitest.page-archive.config.ts` (immediately after `page-backup`): 34/34 passed.
- `node node_modules/vitest/vitest.mjs run` (pure suite): 446/446 passed.
- `node --import tsx tests/page-guard/notes.playwright.ts` (isolated loopback Vite on `127.0.0.1:3997` with off-origin requests aborted): 4/4 damage cases passed with unchanged DB snapshot and exact latest draft preserved.
- Verified `drizzle.__drizzle_migrations` retained 21 rows in all three synthetic databases after the runs.

### Limitations

- Production build and production-bundle browser acceptance were not run (explicitly out of scope for this review).
- Unchanged standalone writer configs (`vitest.dated-writer.config.ts`, `vitest.installed-topic-writer.config.ts`, `vitest.topic-writer.config.ts`, `vitest.mixed-page-writer.config.ts`, `vitest.mixed-page-recovery.config.ts`, `vitest.topic-memory.config.ts`) were not re-run.

## Finding 1: Useful: Playwright retry assertions match `"Not saved yet"` and do not verify retry payloads

Recommendation: defer
Taken: lor-pr45 by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2

In `tests/page-guard/notes.browser.mjs` (lines 28–34 and 53–57), after the `focus` reread sets the status banner back to `"Not saved yet"`, the manual-retry and blocked-navigation checks wait only on `writes === 2 && status().includes("Not saved")` and `writes === 3 && status().includes("Not saved")`, and the `window.fetch` wrapper only reads the response for `writes === 1`. Because `"Not saved yet"` already contains `"Not saved"`, a fast localhost round-trip could satisfy the `until` predicate before React renders the new `"Not saved. ... missing installation metadata ..."` error state, and the script does not directly assert that writes 2 and 3 submitted the newer `draft` text (rather than `"Earlier attempted draft\n"`) and received `{ status: "refused", code: "page-guard-damaged" }`.

In practice, the end-of-run `status` string, blocked navigation, and unchanged DB snapshot already prove all three writes refused without mutating storage, so this does not block merging. Tightening those two waits to require `"missing installation metadata"` (and asserting the intercepted request body / refused response status for all three writes) would make the browser harness stricter.
