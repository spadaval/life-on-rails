---
schema: atelier.review
schema_version: 3
round: 1
commit: b39ec45948f09129c0114b3622a68ae11d566bf7
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Ac30ad4db-110c-45da-a0c8-62950db5b4af
model: null
verdict: approve
created_at: 2026-12-20T08:57:10.249Z
---

## Summary

### Size

- **Complexity:** low — a narrow grammar extension in `scripts/page-backup-locale.ts`, focused trial coverage in `tests/page-backup/locale.trial.ts`, and storage-assumption documentation in `docs/page-backup.md`, with no new state or moving parts.
- **Value:** medium — lets backups from databases in named PostgreSQL default tablespaces restore onto ordinary storage without weakening locale verification, resolving the gap noted in `lor-b4lp`.
- **Risk of merging it:** low — `TABLESPACE` is validated as a nonempty PostgreSQL identifier before exclusion, non-`TABLESPACE` options preserve their existing grammar, dump SQL stays read-only data, and all refusals fail closed before writes with fixed private diagnostics.

The change is proportional to its goal and needs no shrinking.

### What was checked and how

- Reviewed the full diff (`main...b39ec45948f09129c0114b3622a68ae11d566bf7`) across `scripts/page-backup-locale.ts`, `tests/page-backup/locale.trial.ts`, `docs/page-backup.md`, and `.atelier/items/lor-lzru/item.md`, along with callers in `scripts/page-backup.ts` and `scripts/page-backup.mjs`, against the goal, Ready-for-review items, and scope bounds.
- Audited `parseDumpLocale` and `checkRestoreLocale` in `scripts/page-backup-locale.ts`: confirmed `TABLESPACE` accepts only nonempty unquoted (`[a-z_][a-z0-9_$]*`) or double-quoted (`"(?:[^"]|"")*"`, excluding `""`) identifiers and is excluded from the locale comparison only after validation; confirmed all other options retain `/^(?:'(?:[^']|'')*'|[a-z0-9_]+)$/`, duplicate or unknown options and multiple declarations still refuse, dump SQL is never executed, and `PageBackupLocaleError` keeps a fixed code and private message without attaching SQL, paths, database names, or tablespace names.
- Ran an in-memory Node adversarial probe against `parseDumpLocale` covering accepted storage names (unquoted, `$`, `pg_default`, spaces, doubled quotes, literal quote, apostrophe, UTF-8, option-like text inside quotes, newlines, varied option order, split `LC_COLLATE`/`LC_CTYPE`, ICU, and builtin) and 24 malformed, duplicate, injection, and quoted/dollar non-`TABLESPACE` inputs, confirming every refusal throws `PageBackupLocaleError` with the fixed message, no `cause`, and no leaked input text.
- Ran serial validation in an isolated environment (`LOR_ENV_FILE`, `LOR_NO_JOBS`, `LOR_TEST_SKIP_BOOT`, fresh private `HOME`, restricted `PATH` with Node 22.20.0 and PostgreSQL 18.7, and authorized synthetic Unix-socket URLs via `PGHOST`, `DATABASE_URL`, `LOR_TEST_DATABASE_URL`, `LOR_TOPIC_SOURCE_URL`, `LOR_DATED_SOURCE_URL`, `LOR_ARCHIVE_SOURCE_URL`, `LOR_TOPIC_TARGET_URL`, `LOR_DATED_TARGET_URL`, `LOR_ARCHIVE_TARGET_URL`, `LOR_DATED_BACKUP_URL`, and `LOR_BACKUP_TARGET_URL`):
  - `node node_modules/typescript/bin/tsc --noEmit` — passed.
  - `node node_modules/vitest/vitest.mjs run --config vitest.page-backup.config.ts` — 64/64 passed (53 in `tests/page-backup/recovery.trial.ts`, 11 in `tests/page-backup/locale.trial.ts`), verifying actual PG 18.7 custom dumps for unquoted, quoted-with-space, and embedded-quote default tablespaces, dated and matched restore/validate round-trips after dropping the source tablespace and deleting its storage directory, pre-write refusal on malformed/duplicate/unknown options, locale/encoding/provider/ICU/rules mismatches, and stale target `datcollversion`, and fixed private CLI diagnostics.
  - Immediately followed by `node node_modules/vitest/vitest.mjs run --config vitest.page-archive.config.ts` — 34/34 passed (28 in `tests/page-archive/archive.test.ts`, 6 in `tests/page-archive/connection.test.ts`).
- Audited `finally` and `afterAll` teardown paths in `tests/page-backup/locale.trial.ts` for cleanup of temporary tablespaces, storage directories, recovery directories, and the private cluster on failure, and confirmed no temporary `lor-backup-locale-*` directories remained after the run.
- Checked `docs/page-backup.md` for accurate documentation of the database-default storage assumption, ordinary-storage restore without `--create`, unchanged dump/restore flags, per-object placement limit, and test interface, and verified `git diff --check` and `atelier check` pass with no private paths or host details in tracked records.
- **Not checked directly:** real custom dumps from PostgreSQL major versions older than 18 (only PG 18.7 binaries are installed locally; older split `LC_COLLATE`/`LC_CTYPE` syntax with `TABLESPACE` was verified via parser tests); no pre-fix failing reproduction was re-run since product edits and other checkouts are out of scope for review.
