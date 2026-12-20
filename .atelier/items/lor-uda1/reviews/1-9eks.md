---
schema: atelier.review
schema_version: 3
round: 1
commit: 2c25af49adc7492eb43dfc84dfdb90b33ea5e015
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A069daab2-3967-46d6-9879-58425813557e
model: null
verdict: changes
created_at: 2026-12-19T20:49:58.149Z
---

## Summary

Reviewed `main...2c25af49adc7492eb43dfc84dfdb90b33ea5e015` against `.atelier/items/lor-uda1/item.md`, `.atelier/missions/lor-wogz/mission.md`, `.atelier/missions/lor-wogz/decisions.md`, and `.atelier/missions/lor-c4tz/decisions.md`. Inspected all 16 changed/added files, including `scripts/page-writer-core.ts`, `scripts/dated-writer.ts`, `scripts/dated-contract.ts`, `scripts/dated-pages.ts`, `scripts/writer-git.ts`, `scripts/topic-writer.ts`, `src/server/memory/pages.ts`, `docs/dated-writer.md`, `docs/topic-writer.md`, and `tests/dated-writer/*`. Verified via `git grep` that no code in `src/` or `cli/` imports or activates the dated writer.

Ran all suites sequentially against the dedicated pre-migrated `dated_source_test` and `dated_restore_test` databases (`LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, `LOR_TEST_SKIP_BOOT=1`): `pnpm test:dated-writer` (26/26 passed; 75-page/88-version fixture measured ~478 ms enrollment, 17 ms read, 87 ms edit, 215 ms restart, 267 ms rebuild), `pnpm test:topic-writer` (20/20 passed), `pnpm test:topic-memory` (21/21 passed), `pnpm test` (425/425 passed), `pnpm typecheck`, `git diff --check main...2c25af49adc7492eb43dfc84dfdb90b33ea5e015`, and `atelier check`. Also ran targeted reproduction checks against `dated_source_test` for guard restore divergence, dated refusal codes, and CLI argument validation.

- **Complexity:** high — introduces a shared Git-first publisher core (`page-writer-core.ts`), a durable publication journal/marker, a mandatory file-adapter contract, versioned SQL guards, and an operator CLI that `lor-dwp5` and `lor-sknk` must build on.
- **Value:** high — delivers the core reversible daily/weekly ownership, session persistence, receipt, rebuild, and guard-restore foundation required by `lor-wogz`.
- **Risk of merging it:** medium — disabled by default with no serving routes or startup DDL, so it does not affect running installations today, but contract bugs in guard restoration, refusal codes, and operator CLI validation would propagate directly into `lor-dwp5` and `lor-sknk`.

The scope fits the outcome well; no `Shrink:` or `Reject:` finding applies. Three `fix now` findings were reproduced and should be resolved before merge.

## Finding 1: Important: `restoreGuards` accepts untracked dated rows and `member` slug drift before reinstalling triggers

Recommendation: fix now

`scripts/page-writer-core.ts` lines 577–598 implement `PageWriter.restoreGuards`, whose documented purpose (`docs/dated-writer.md` lines 76–79) is to verify the installation, pinned baseline, and exact recorded SQL projection before reinstalling the four public-table triggers after a schema-filtered restore or a disabled-trigger window.

However, line 588 only checks:
```ts
requireThat(prior && isDeepStrictEqual(await readGroup(tx, await writer.group(tx)), prior.snapshot), "restored SQL differs from its recorded Git projection");
```
Because `readGroup` filters `public.page` and `public.page_version` strictly by the `id`s listed in `lor_dated_writer.member`:
1. Any untracked `days/%` or `weeks/%` row created in `public.page` while triggers were missing or disabled is completely ignored.
2. Any slug mismatch inside `lor_dated_writer.member` itself is ignored because `restoreGuards` omits the `isDeepStrictEqual(members(prior.snapshot), group)` check that `reconcile` performs on line 447.

Reproduced against `dated_source_test`: after `ALTER TABLE public.page DISABLE TRIGGER lor_dated_guard` and `createPage(db, { slug: "days/2027-02-02", ... })`, both `DatedWriter.restoreGuards(...)` and `DatedWriter.open(...)` succeeded. Afterwards, `days/2027-02-02` was permanently trapped in `public.page` with no Git or file backing: ordinary `updatePage` failed with Postgres `55000` (`enrolled page requires the Git writer`), `writer.update` failed with `page is not enrolled; use the ordinary writer`, and `writer.create` failed with `page-exists`, while readers still saw the unbacked SQL row under an allegedly verified view.

**Fix:** In `restoreGuards`, fetch `group = await writer.group(tx)` and all dated candidates `SELECT id, slug FROM public.page WHERE slug LIKE 'days/%' OR slug LIKE 'weeks/%' ORDER BY slug`, and require both `isDeepStrictEqual(members(prior.snapshot), group)` and `isDeepStrictEqual(members(prior.snapshot), candidates)` before dropping/recreating triggers. Add a regression test proving `restoreGuards` refuses an untracked `days/%` or `weeks/%` row.

## Finding 2: Important: Dated refusals conflate stale base and per-note file sessions with `topic-writer-unavailable`, and mask `page-exists` on legacy creates

Recommendation: fix now

`scripts/page-writer-core.ts` mixes normal per-note workflow refusals with the fatal storage-unavailable code and checks file writability ahead of slug uniqueness on creates, violating the documented contract for `lor-dwp5` and `lor-sknk` (`docs/dated-writer.md` lines 86–87, 143–148; `.atelier/missions/lor-wogz/decisions.md` lines 25, 97–99):

1. **Stale base on `importFile` (`scripts/page-writer-core.ts:642`):** `requireThat(input.base === page.head_version, "file draft has a stale base")` throws `Refused("topic-writer-unavailable", ...)` with empty `detail: {}` instead of `Refused("stale-base", ..., { head_version: page.head_version, head_body: page.body })`.
2. **Active file session on `update` (`scripts/page-writer-core.ts:646`):** `requireThat(!state.sessions?.some(s => s.slug === input.slug), "page belongs to a file session")` throws `Refused("topic-writer-unavailable", ...)`, whereas an unclaimed draft on line 647 delegates to `files.writable` and throws a per-note code (`file-draft`). Downstream `lor-sknk` handlers cannot distinguish a single-note file lock (where other notes remain writable and the UI shows file status/import instructions) from an unverified/unavailable Git store (`topic-writer-unavailable`).
3. **Legacy duplicate `create` during an active session or draft (`scripts/page-writer-core.ts:704-707`):** `files.writable(context, input.slug)` runs before checking whether `input.slug` already exists in `createPageInTransaction`. A legacy repeat `create` (without `operationId`) on an existing page that currently has an open session or unclaimed draft fails with `file-draft` instead of `page-exists`.

Reproduced against `dated_source_test`:
- `importFile("days/2026-12-01", 1, ...)` against head version 2 returned `{ code: "topic-writer-unavailable", detail: {}, msg: "file draft has a stale base" }`.
- `update({ slug: "days/2026-12-01", base: 2, ... })` during an open session returned `{ code: "topic-writer-unavailable", msg: "page belongs to a file session" }`.
- `create({ slug: "days/2026-12-01", ... })` (no `operationId`) during an open session returned `{ code: "file-draft", msg: "file draft or session exists" }`.

**Fix:** Throw `new Refused("stale-base", ..., { head_version: page.head_version, head_body: page.body })` on line 642; use a distinct per-note refusal code (e.g. `file-session` or `file-draft`) on line 646 and document it in `docs/dated-writer.md`; and check slug existence (or run `createPageInTransaction` before `files.writable` inside the transaction) in `create` so existing slugs always return `page-exists` while missing slugs with external files still refuse via `files.writable`. Add regression tests for all three cases.

## Finding 3: Important: `dated-pages` CLI reconciles durable state and executes `--adapter` before validating command and mutation arguments

Recommendation: fix now

`scripts/dated-pages.ts` line 29 explicitly comments:
`// Evaluate required mutation inputs before opening (open may reconcile a durable publication).`

However:
1. For `edit`, `release`, and `import`, `get("slug")`, `get("version")`, `get("session")`, `get("file")`, `get("digest")`, `get("operation-id")`, and `readFile(get("file"), "utf8")` are only evaluated on lines 38–40, **after** `await DatedWriter.open(options)` has already run on line 35. Any mistyped/missing flag or unreadable `--file` triggers reconciliation side effects in Git, files, and SQL before the CLI rejects the command.
2. Line 22 dynamically imports `--adapter` and line 24 invokes `adapter.createDatedFiles(...)` **before** line 28 checks whether `command` is a valid subcommand.
3. `Number(get("version"))` on lines 38 and 40 does not validate that `--version` is a positive base-10 integer (e.g. `"abc"` becomes `NaN`, `"1.5"` passes as a float until deeper checks).

Reproduced against `dated_source_test`: after leaving a pending SQL projection (`after-projection` failure), calling `datedPages(["edit", "--repository", ..., "--prefix", "Journal", "--adapter", ..., "--database-url", ...])` (missing `--slug`) threw `"--slug is required"` only **after** `lor_dated_writer.control.projected` had already been advanced by `DatedWriter.open`. Calling `datedPages(["not-a-cmd", ...])` executed `createDatedFiles()` from `--adapter` before throwing `"unknown dated-pages command"`.

**Fix:** Validate the command name and all required/allowed arguments for that command (including positive integer validation for `--version` and reading `--inventory`/`--file`) before importing the adapter or calling `DatedWriter.open`. Add a CLI test confirming malformed `edit`/`import` and unknown commands fail without loading the adapter or reconciling pending state.

## Finding 4: Useful: `preflight` and `rebuild` do not check for an existing control schema before file callbacks

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: Already fixed in 610c833c. Both preflight and rebuild check for existing ownership before file access. Review 2-0tbk verified it.

In `scripts/page-writer-core.ts`:
- `preflight` (lines 465–478) does not check `SELECT to_regnamespace(${this.schema}) AS schema`, so `DatedWriter.inspect` succeeds when pointing a freshly marked vault at a database that already has an active or reversed `lor_dated_writer` schema, and `activate` later fails with a raw PostgreSQL `42P06` error instead of `Refused("topic-writer-unavailable", ...)`.
- `rebuild` (lines 560–564) calls `await writer.files(state, head, null)` **before** `await tx.unsafe(DATED_GUARDS)`, so running `rebuild` against a database that already has `lor_dated_writer` mutates the file adapter before SQL fails with `42P06`.
- Minor consistency gap: the clean-import session-release path in `mutate` (lines 655–660) omits `await this.opts.boundary?.("after-projection", tx)` and `requireThat(await this.ref() === revision, ...)` that the other publication paths perform.

Checking `to_regnamespace(this.schema) IS NULL` up front in `preflight` and `rebuild` (and adding the post-projection ref check in lines 655–660) would keep failure behavior uniform without mutating files first.
