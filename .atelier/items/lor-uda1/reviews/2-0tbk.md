---
schema: atelier.review
schema_version: 3
round: 2
commit: aaa3fd7b533b64d9fab489ea1fc7e32ce35f7aec
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3Ad39f4245-cde3-4cbf-b53f-f5995a80cd13
model: null
verdict: approve
created_at: 2026-12-19T21:06:31.022Z
---

## Summary

Reviewed the combined change `main...aaa3fd7b533b64d9fab489ea1fc7e32ce35f7aec`, specifically the round-2 fix commit `610c833c0496f17428cd0a57edd2245ee517b026` and the merge of `main` (`lor-r2pv`, `ca2696263713e7e9b96fc3d823571d5501d5b80c`), against the round-1 objections in `1-9eks.md`, `.atelier/items/lor-uda1/item.md`, and `.atelier/missions/lor-wogz/decisions.md`.

Inspected `scripts/page-writer-core.ts`, `scripts/dated-pages.ts`, `scripts/dated-writer.ts`, `scripts/dated-contract.ts`, `scripts/topic-writer.ts`, `scripts/writer-git.ts`, `src/server/memory/pages.ts`, `src/server/memory/client.ts`, `scripts/topic-clients.ts`, `docs/dated-writer.md`, `docs/topic-writer.md`, and `tests/dated-writer/writer.test.ts`. Confirmed via `git grep` that nothing in `src/` or `cli/` imports or activates the dated writer.

Verified that the round-1 deferred finding (`1-9eks.4`: checking `to_regnamespace` in `preflight`/`rebuild` before file callbacks, and verifying the ref after `after-projection` on clean session-release imports) and the topic guard message regression (`enrolled topic requires the Git writer` vs `enrolled page requires the Git writer`) introduced when merging `lor-r2pv` were also resolved and covered by tests.

Ran all suites serially against the pre-migrated isolated `dated_source_test` and `dated_restore_test` databases (`LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, `LOR_TEST_SKIP_BOOT=1`, `PGHOST=/tmp/os-routing.6wpTxXxx/pg-socket`):
- `pnpm test:dated-writer`: 32/32 passed (75-page/88-version fixture: ~455 ms enroll, 19 ms read, 89 ms edit, 219 ms reopen, 267 ms rebuild)
- `pnpm test:topic-writer`: 25/25 passed (20 writer + 5 merged topic client tests)
- `pnpm test:topic-memory`: 21/21 passed
- `pnpm test`: 425/425 passed (47 files)
- `pnpm typecheck`: passed
- `git diff --check main...aaa3fd7b533b64d9fab489ea1fc7e32ce35f7aec`: clean
- `atelier check`: clean

Did not run live data checks, migrations, or production/browser builds (out of scope for this item; real vault adapter and serving/browser integration remain in `lor-dwp5` and `lor-sknk`). All three round-1 `fix now` findings are resolved with no new blocking issues found.

## Finding 1: Important: `restoreGuards` accepts untracked dated rows and `member` slug drift before reinstalling triggers
Recommendation: fix now
Was: 1-9eks.1
Response: fixed in 610c833c0496f17428cd0a57edd2245ee517b026
Now: fixed

Verified in `scripts/page-writer-core.ts`: `group(tx)` now compares `lor_dated_writer.member` against all `public.page` rows matching `days/%` or `weeks/%` (`ORDER BY slug`), and `restoreGuards` verifies both `isDeepStrictEqual(members(prior.snapshot), group)` and `isDeepStrictEqual(await readGroup(tx, group), prior.snapshot)` before dropping or recreating triggers. Regression tests in `tests/dated-writer/writer.test.ts` confirm both an untracked `days/2027-02-02` row and a renamed `lor_dated_writer.member` slug are refused by `restoreGuards` (leaving triggers disabled) and by `DatedWriter.open`, without advancing the Git ref. `docs/dated-writer.md` documents the check and recovery guidance.

## Finding 2: Important: Dated refusals conflate stale base and per-note file sessions with `topic-writer-unavailable`, and mask `page-exists` on legacy creates
Recommendation: fix now
Was: 1-9eks.2
Response: fixed in 610c833c0496f17428cd0a57edd2245ee517b026
Now: fixed

Verified in `scripts/page-writer-core.ts`: `importFile` now throws `Refused("stale-base", ..., { head_version, head_body })`, `update` on an active file session throws `Refused("file-session", ...)`, and `create` checks slug existence in `state.snapshot.pages` before `files.writable` so legacy duplicate creates return `Refused("page-exists", ..., { existing })` even during an open session or draft. Regression tests in `tests/dated-writer/writer.test.ts` cover all three codes and confirm the session remains intact for a valid subsequent import. `docs/dated-writer.md` documents all three contracts.

## Finding 3: Important: `dated-pages` CLI reconciles durable state and executes `--adapter` before validating command and mutation arguments
Recommendation: fix now
Was: 1-9eks.3
Response: fixed in 610c833c0496f17428cd0a57edd2245ee517b026
Now: fixed

Verified in `scripts/dated-pages.ts`: `datedPages` validates the command name, exact per-command allowed/required flags (rejecting unknowns, duplicates, and missing values), confirmation text, local database URL, absolute `--adapter`, `--slug`, positive safe base-10 integer `--version`, `--session`/`--operation-id`, `--inventory`/`--pin`, `--baseline`, and strict UTF-8 decoding (`ignoreBOM: true`) plus SHA-256 `--digest` of `--file` before dynamically importing `--adapter` or calling `DatedWriter.open`. Regression tests in `tests/dated-writer/writer.test.ts` use a tripwire `--adapter` module to prove invalid commands, options, versions, missing files, digest mismatches, and invalid UTF-8 bytes all fail before loading the adapter. `docs/dated-writer.md` documents these CLI checks.
