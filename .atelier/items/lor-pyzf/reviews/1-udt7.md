---
schema: atelier.review
schema_version: 3
round: 1
commit: e07cfff867d433c4b627935e1f9b69a7423780be
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A6efcc847-feac-4ff3-8168-1361c5681279
model: null
verdict: approve
created_at: 2026-12-19T23:33:40.668Z
---

## Summary

Reviewed the full item diff (`main...e07cfff867d433c4b627935e1f9b69a7423780be`: `scripts/lor-journal.mjs`, `scripts/lor-journal.ts`, `docs/lor-journal.md`, `tests/dated-writer/journal.test.ts`, and `.atelier/items/lor-pyzf/item.md`) alongside the underlying dated-writer modules (`scripts/dated-files.ts`, `scripts/dated-writer.ts`, `scripts/dated-contract.ts`, `scripts/page-writer-core.ts`, `scripts/page-archive.ts`, `src/shared/diff.ts`, `src/server/env.ts`, `src/server/clock.ts`, and `docs/dated-writer.md`).

Checked all requested boundaries and behaviors:
- **Installed vs source launcher boundary & safe config handling:** Verified `scripts/lor-journal.mjs` requires an explicit symlink for normal env-file dispatch, parses `LOR_ENV_FILE` (or `~/.config/life-on-rails/env`) as data via `util.parseEnv` without shell evaluation, honors explicit environment overrides including empty values, isolates only the four dated-writer/database keys, and disables `LOR_ENV_FILE`, jobs, and boot before loading TypeScript. Verified direct source invocations require `--test-config` inside the system temp directory, `synthetic: true`, a temporary synthetic vault, matching `DATABASE_URL`/`LOR_TEST_DATABASE_URL`, a `*_test` local socket database, and disabled env/jobs/boot.
- **One-note output & terminal escapes:** Verified `status` prints only slugs, published bases, file states, claimed/unclaimed flags, and unenrolled file counts (omitting bodies, diffs, titles, paths, session IDs, and digests). Verified `review` prints only the selected relative path, base, state, SHA-256, JSON-quoted line diff preserving CRLF, missing final newline, BOM, and Unicode while escaping terminal/C1/format/bidi/line-separator controls, and a shell-quoted copyable import command rejecting control characters in launcher paths. Verified error handling never forwards raw writer/OS/driver diagnostics or page content.
- **Version/digest/retry safety, clean release, draft races, read-only behavior & reversal:** Verified `status` and `review` hold advisory lock `(190027, 2)` in a `repeatable read read only` SQL transaction and refuse pending publications (`after-journal`, `after-ref`, `after-files`, `state.pending`), mismatched markers/installations, disabled mode, unenrolled state, and reversed state without opening `DatedWriter` or mutating state. Verified `import`, `claim`, and `release` delegate to `DatedWriter` with deterministic `journal:<sha256>` operation IDs, rechecking base and saved digest under the writer lock, detecting repeats (`already-published`), stale bases, changed/missing/invalid-UTF-8 files, and raced edits while preserving other drafts, prior versions, unrelated working files, and `.git/index`. Verified clean claim resume, clean import session release without adding a version, dirty release refusal, and reversal refusal including after `removeGuards`.
- **Verification run serially against the assigned pre-migrated disposable synthetic `*_test` socket database:**
  - Focused suite (`pnpm exec vitest run --config vitest.dated-writer.config.ts tests/dated-writer/journal.test.ts`): 10/10 passed.
  - `pnpm typecheck`, `node --check scripts/lor-journal.mjs`, `atelier check`, `git diff --check main...e07cfff867d433c4b627935e1f9b69a7423780be`: all passed.
  - Independent synthetic probe of a temporary installed symlink in a clean user environment (only synthetic `HOME` and `PATH` set, no `LOR_ENV_FILE`/`DATABASE_URL`/`LOR_NO_JOBS`/`LOR_TEST_SKIP_BOOT`): verified default `~/.config/life-on-rails/env` discovery, empty-file review `(no changes)`, explicit empty `LOR_DATED_MODE=""` override refusal, changed CRLF/no-final-newline import via copyable `'lor-journal'` command, repeat `already-published` refusal, and refusal after `reverse` + `removeGuards`.

Could not check a host-installed launcher or live vault/database (deliberately out of scope).

### Size

- **Complexity:** low — two compact local scripts over the existing `datedFileStatus`, `DatedWriter`, and `createDatedFiles` APIs, with no new serving surface or storage protocol.
- **Value:** high — delivers the operator's single-note review and exact-byte import workflow cleanly without manual operator flags or leaking other notes.
- **Risk of merging it:** low — opt-in local helper and tests only; source checkout is strictly fenced to synthetic `_test` fixtures and all mutations remain governed by the locked `DatedWriter`.

The scope and implementation are proportional to the outcome; no shrink or rejection is needed.

## Finding 1: Useful: Read-only precheck omits SQL guard trigger verification

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: Fixed in f63c4d70. Status and review share the four-trigger check and refuse a disabled trigger

In `scripts/lor-journal.ts` (`journal`, lines 55–76), the read-only inspection transaction verifies `lor_dated_writer.control` (`active`, `format`, `repository`, `prefix`, `baseline`, `projected`), the vault marker, and `datedFileStatus`, but does not check that the four public-table guard triggers (`lor_dated_guard` and `lor_dated_truncate` on `public.page` and `public.page_version`, `tgenabled = 'O'`) are present as `PageWriter.guards` does.

If a schema-filtered backup is restored without running `restore-guards` (leaving `control.active = true` with missing triggers), `lor-journal status` and `lor-journal review` still succeed and print a copyable `import` command that then fails when `DatedWriter.open` checks guards. Adding the four-trigger check to the read-only precheck would catch that misconfiguration immediately during inspection. Because `DatedWriter.open` still blocks any mutation and this only occurs after an incomplete restore, it does not block merge.

## Finding 2: Useful: Installed-launcher test does not clear inherited test env variables

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: Fixed in f63c4d70. The installed fixture starts with only HOME and PATH and imports changed bytes

In `tests/dated-writer/journal.test.ts` (lines 25 and 176–187), the installed-launcher test merges `...env()` (which inherits `DATABASE_URL` and sets `LOR_NO_JOBS=1` and `LOR_TEST_SKIP_BOOT=1`) and passes `LOR_ENV_FILE` explicitly, then runs a clean (`unchanged`) import. As a result, the test suite does not directly exercise three real-operator paths on the installed launcher: default `~/.config/life-on-rails/env` discovery when `LOR_ENV_FILE` is unset, reading `DATABASE_URL` from the env file when unset in `process.env`, and running a changed `import` (which lazily loads `src/server/memory/pages.ts` -> `clock.ts` -> `env.ts`) without pre-set `LOR_NO_JOBS`/`LOR_TEST_SKIP_BOOT`.

An independent clean-environment probe confirmed all three paths work as intended, so this is a test-coverage hardening opportunity rather than a behavioral defect.
