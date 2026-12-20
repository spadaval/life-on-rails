---
schema: atelier.review
schema_version: 3
round: 1
commit: a64064f1706d8e79ce3b80a83fac523b6d8a501d
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A8fb3bd4e-b685-4635-b93c-c1c0a6d480af
model: null
verdict: approve
created_at: 2026-12-20T08:34:20.910Z
---

## Summary

Independently reviewed `lor-pr45` round 1 at submission `a64064f1706d8e79ce3b80a83fac523b6d8a501d` (`git diff main...a64064f1706d8e79ce3b80a83fac523b6d8a501d`, commits `9dff9fee`, `e8d0e786`, `a64064f1`) against `.atelier/items/lor-pr45/item.md`, the motivating finding in `.atelier/items/lor-vvtl/reviews/1-c2gp.md`, and the Notes editor and guard-error implementation (`src/routes/notes.tsx`, `src/server/memory/pageWriteError.ts`, `tests/installed-topic-writer/fixture.ts`).

### Size

- **Complexity:** low — localized to the two existing page-guard Playwright test files (`tests/page-guard/notes.browser.mjs` and `tests/page-guard/notes.playwright.ts`) using TanStack Start's installed `seroval` codec, with no product, guard, job, or writer changes.
- **Value:** medium — closes the deferred review gap from `lor-vvtl` by proving manual and navigation retries actually send the latest draft and render fresh `page-guard-damaged` refusals rather than matching pending `"Not saved yet"` or prior error text.
- **Risk of merging it:** low — test-only change in an opt-in loopback Playwright harness; failures surface directly and are trivial to revert.

The change is proportionate to its value, stays strictly within scope, and satisfies every ready-for-review criterion. No findings were identified.

### What was verified

- **Request and reply verification across all three saves:** Both `notes.browser.mjs` and `notes.playwright.ts` now target `POST /_serverFn/...` requests specifically for `savePageFn_` rather than any server-function POST. Each browser-cloned request body is checked byte-for-byte against Playwright's wire-forwarded `postData` (except the intentionally mutated `old-body` negative attempt) and decoded via TanStack Start's installed `seroval` codec (`fromJSON` / `fromCrossJSON`). Across all four missing-table fixtures (`lor_topic_writer`/`lor_dated_writer` × `control`/`member`), save 1 submits `Earlier attempted draft\n` and saves 2 and 3 submit the latest Unicode draft (`Latest mounted ordinary draft 雪\nTyped while the refused reply was held.\n`) for `slug: "notes/control"` at `base: 4`. All three replies must be HTTP 200 with `status: "refused"`, `code: "page-guard-damaged"`, actionable recovery text (`missing installation metadata` and `separate copy`), and no SQL/schema/path details (`/lor_(topic|dated)_writer|42P01|SELECT|\/tmp\//`).
- **Fresh response and status transitions:** Every `savePageFn_` reply is held on its own barrier until the mounted editor displays `Saving…` and `!actionable()` holds, clearing `"Not saved yet"` before save 2 and clearing save 2's earlier refusal before save 3. Releasing each barrier must deliver that reply and render `Not saved.`, `missing installation metadata`, `separate copy`, the `Try saving again` button, and the exact `reply.message`, with no overlapping saves (`writes.length === index`). Each delivery asserts the exact latest draft text, same `.cm-content` DOM node, and same CodeMirror `EditorView` instance; navigation remains blocked on `notes/control`; and `readSnapshot` matches the pre-test SQL snapshot on every positive and negative run.
- **Negative checks:** `LOR_GUARD_NEGATIVE=old-body` rewrites the forwarded wire body on attempt 2 or 3 back to `Earlier attempted draft\n` and `LOR_GUARD_NEGATIVE=different-reply` rewrites only `reply.code` to `fictional-different-refusal` while preserving HTTP 200, `status: "refused"`, and the actionable message. Both require `assert.rejects` to match the exact expected assertion (`save <n> did not submit latest draft` or `save <n> did not return page-guard-damaged refusal`), preventing unrelated errors from passing as negative evidence.

### Checks executed

Ran serially in fresh private temporary `HOME` directories with `PATH=$HOME/.local/opt/node-v22.20.0-linux-x64/bin:/usr/lib/postgresql/18/bin:/usr/bin:/bin`, `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, `LOR_TEST_SKIP_BOOT=1`, the exclusive PG18 socket (`$PGHOST`), and the synthetic source/recovery/backup Unix URLs:

- `git diff --check main...a64064f1706d8e79ce3b80a83fac523b6d8a501d`: passed.
- `node node_modules/typescript/bin/tsc --noEmit`: passed.
- `node --import tsx tests/page-guard/notes.playwright.ts`: 4/4 cases passed (`lor_topic_writer.control`, `lor_topic_writer.member`, `lor_dated_writer.control`, `lor_dated_writer.member`), each showing 3 saves with distinct `operationId`s, earlier draft on save 1, latest Unicode draft on saves 2 and 3, HTTP 200 `page-guard-damaged` refusals, retained latest draft, and unchanged SQL snapshot.
- `LOR_GUARD_NEGATIVE=old-body LOR_GUARD_NEGATIVE_ATTEMPT=2 node --import tsx tests/page-guard/notes.playwright.ts`: 4/4 rejected as expected with `save 2 did not submit latest draft` and unchanged SQL snapshot.
- `LOR_GUARD_NEGATIVE=old-body LOR_GUARD_NEGATIVE_ATTEMPT=3 node --import tsx tests/page-guard/notes.playwright.ts`: 4/4 rejected as expected with `save 3 did not submit latest draft` and unchanged SQL snapshot.
- `LOR_GUARD_NEGATIVE=different-reply LOR_GUARD_NEGATIVE_ATTEMPT=2 node --import tsx tests/page-guard/notes.playwright.ts`: 4/4 rejected as expected with `save 2 did not return page-guard-damaged refusal` and unchanged SQL snapshot.
- `LOR_GUARD_NEGATIVE=different-reply LOR_GUARD_NEGATIVE_ATTEMPT=3 node --import tsx tests/page-guard/notes.playwright.ts`: 4/4 rejected as expected with `save 3 did not return page-guard-damaged refusal` and unchanged SQL snapshot.

### Limitations

- As noted in the item report, the browser exercise runs against the isolated loopback Vite development server and its dev `/_serverFn/` RPC encoding; production build and production-bundle verification were not run and are outside scope.
