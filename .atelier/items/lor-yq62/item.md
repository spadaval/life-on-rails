---
schema: atelier.item
schema_version: 3
id: lor-yq62
title: Keep the existing database backup restorable after a switch to dated Markdown
status: changes_requested
mission: lor-wogz
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A4b75648e-f2ce-4a68-8f96-71b8164c523a
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T23:55:42.217Z
---

## Goal

The existing local backup runs pg_dump. After someone enables the dated
writer, that dump omits its private Git history and saved editor drafts.
Keep the backup people already run useful after the switch. Make a
successful backup independently restorable without the original vault.

## Ready for review

- [x] Keep ordinary installations on the daily PostgreSQL dump with the
      existing seven-success retention. When the database has active
      dated ownership, save the matching SQL dump, private Git history,
      working files and recovery state as a verified set. Use the existing
      backup code and writer lock. Keep the SQL restore path clear.
- [x] Refuse incomplete or mismatched installation settings, a moving
      capture or a missing vault without reporting success or rotating
      the last good backup. A disabled or reversed writer cannot silently
      weaken protection. Keep backups private. Print no titles, bodies,
      tokens, private paths or file names from the vault.
- [x] Exercise the actual entry point against disposable socket databases
      with a minimal environment and fictional files. Restore to new
      targets after a later edit and an outstanding draft. Check SQL rows,
      receipts, Git history, saved files, status, guard state and a fresh
      client read. Cover the ordinary path, rotation and failure.
- [x] Document how to verify and restore each form and the limits on
      unsaved buffers and concurrent edits. Run focused tests, typecheck,
      shell syntax and repository checks.

## Scope

Improve the existing backup command. Keep the existing schedule and
service unchanged. No new timers, network targets, vault publications,
live reads, production installation, migrations or owner examples.
Do not erase failed captures, original data or unrelated backup files.

## Report

The existing shell command now preserves the data needed to restore a
dated installation. It still runs from the selected release outside the
checkout with Node 22 on a minimal PATH. It reads only the four backup
settings from env-file data and existing environment values, without
starting the application. No service, schedule, release installation or
activation changed.

SQL ownership is checked under the publisher lock. Ordinary installations
keep the seven newest successful SQL dumps by modification time, using
unique names and retaining failed `.dump.partial` files. Active dated
ownership requires matching settings and enabled guards. Missing settings,
a missing vault or an installation mismatch refuse instead of falling
through to SQL-only success. Inactive ownership after reversal still
requires and preserves the dated set; prior SQL backups stay untouched.

The existing `backupDatedVault` machinery now shares one capture function
with this command. The publisher lock and SHARE locks on page, history,
control and membership tables keep application writes out of the capture.
The SQL dump uses an exported snapshot before writing the Git bundle and
file container. File/ref/control comparisons reject a moving capture;
only a complete set gets artifact hashes and `COMPLETE.json`. Failed
captures and all dated sets are retained privately. Nothing opens or
reconciles the source writer during backup.

### Validation and independent reproduction

Use only the two dedicated pre-migrated empty socket databases authorized
for this item. Set `PGHOST` to their private socket directory first. The
following commands use fictional databases and reset only those two:

```sh
export DATABASE_URL="postgres:///journal_backup_src_test?host=$PGHOST"
export LOR_TEST_DATABASE_URL="$DATABASE_URL"
export LOR_DATED_SOURCE_URL="$DATABASE_URL"
export LOR_BACKUP_TARGET_URL="postgres:///journal_backup_target_test?host=$PGHOST"
export LOR_DATED_TARGET_URL="$LOR_BACKUP_TARGET_URL"
export LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1
pnpm test:dated-writer tests/dated-writer/backup-postgres.test.ts tests/dated-writer/writer.test.ts
pnpm typecheck
bash -n scripts/backup-postgres.sh
node --check scripts/backup-postgres.mjs
git diff --check
atelier check
```

All 44 tests pass, including 12 command and restore tests and 32 existing
dated writer regressions. Four new regressions first failed on the original
implementation. A service with an unusable PATH node now uses the installed
runtime and discovers the default settings file. An explicit missing or
empty settings path refuses, while three blank dated values work without
an enrollment. Both dump paths ignore conflicting libpq environment
variables. A backwards clock and tied timestamps keep the fresh dump and
six previous successes. The test pauses the dump using pipes relative to
the fixture executable so it needs no additional environment variables.
Typecheck, shell and JavaScript syntax,
diff whitespace and Atelier record/component checks pass. The actual
executable shell command runs from a fictional directory and HOME with
`/usr/bin:/bin`. The race tests prepend only a local FIFO gate for the real
`pg_dump`. SQL-only rotation includes the original dump naming scheme and
verifies the latest rows survive restore. Simulated failure keeps partial
output without rotating good dumps or leaking stderr contents.

The dated restore removes access to the fictional source vault and checks
exact SQL rows, receipt replay, retained Git history, owned sessions,
saved file/status state, dump guard triggers and a fresh writer read.
Separate restores cover an interrupted publication with a displaced draft
and an attached staging pair alongside an owned waiting draft. Further
checks cover disabled/missing/mismatched settings, missing vaults/guards,
marker mismatch, SQL-only reads after reversal, queued app writes and a
moving editor save. The existing three-database vault suite was not run:
this assignment authorizes only two databases. No heavy build, live data,
real endpoint, installation or network backup was used.

### Risks and handoff

Page writes wait for the backup's locks through dump and verification.
Text editors and external Git/file tools do not take those locks. The
before/after checks detect changes between observations, but they cannot
make an arbitrary editor atomic. Quiesce external writers for a guaranteed
capture; unsaved buffers are outside it. A later save belongs to the next
backup. No power-cut or network-filesystem guarantee was tested.

Dated sets and incomplete captures are deliberately not rotated. They use
disk until an operator retires them after verifying another copy. The set
contains only the dated directories, private history and recovery state;
other vault files and refs need their own backup. Restore instructions in
`docs/dated-writer.md` keep the SQL path explicit, require independent
targets, and distinguish deliberate offline repository relocation and file
recovery from activation.

Ready for a fresh independent review. Remain on `lor-yq62`; the mission
lead owns review, merge, publication and any later installation.

### Responses

- 1-w3wq.1: fixed in b6f33a7aa45d304aee0a12706a88b78e3c05acc7
- 1-w3wq.2: fixed in b6f33a7aa45d304aee0a12706a88b78e3c05acc7
