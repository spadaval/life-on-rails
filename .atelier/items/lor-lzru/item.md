---
schema: atelier.item
schema_version: 3
id: lor-lzru
title: Restore a source database with a named tablespace without weakening the locale check
status: approved
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A5f338b80-cc13-4f0e-9d6b-117ff1de7a36
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T08:43:06.770Z
---

## Goal

A backup from a database stored in a named PostgreSQL tablespace can
restore into a compatible empty database on ordinary storage. The
[locale review](../lor-b4lp/reviews/1-kv13.md) found that PostgreSQL 18
leaves the database's `TABLESPACE` option in the printed declaration.
It describes storage and does not change the language rules that generate
search columns.

## Ready for review

- [x] Reproduce the refusal with a disposable PostgreSQL 18 custom dump.
  Test unquoted and quoted database tablespace names, including an embedded
  quote. Compare the actual declaration and matching locale. No source
  storage location is required on the destination.
- [x] Verify both dated and matched restore paths. Retain refusal before
  either target changes on malformed or duplicate options, an unknown
  option, mismatched encoding, provider, locale, rules or an invalid
  target collation version. Keep diagnostics private.
- [x] Document the storage assumption. Run typecheck and the backup suite
  followed immediately by the archive suite on synthetic databases. Check
  that newly created databases and storage are cleaned up on failure.

## Scope

Keep parsing the archived declaration as data. Never execute it, create
a database from a dump or copy its tablespace locations. Support the
database default only. Do not assume arbitrary per-object placement or
change permissions, writer formats, locale comparisons or ownership.
Use only disposable Unix-socket fixtures and local PostgreSQL binaries.
No live database, services, configuration, network calls or heavy build.

## Report

A database using a named default tablespace now restores into an existing,
compatible empty database on ordinary storage. `TABLESPACE` must be a valid,
nonempty identifier, including quoted identifiers with doubled quotes. It is
excluded from the locale comparison only after validation. Duplicate and
unknown options still refuse, and other option values retain their previous
grammar. The dump SQL remains data; dump/restore flags, storage policy,
permissions, ownership, writer formats and locale comparisons are unchanged.
The storage assumption and per-object limit are documented in
`docs/page-backup.md`.

Implementation commit: `fd2f709333eeaa76c16203e8919f4e412c47f87a`.

Validation used local Node 22.20.0 and PostgreSQL 18.7, the supplied restricted
PATH, a fresh private HOME and `LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1
LOR_TEST_SKIP_BOOT=1`. Source, recovery and backup URL variables were assigned
only to their authorized synthetic Unix-socket databases. All provisioning,
catalog mutations and tablespace operations occurred inside the trial's own
fresh private cluster, run by the ordinary OS user with TCP disabled. The
supplied fixture's databases, cluster, roles and tablespaces were not created
or dropped.

Commands and results:

- Before the fix, `node node_modules/vitest/vitest.mjs run --config
  vitest.page-backup.config.ts tests/page-backup/locale.trial.ts -t 'actual
  PG18 database default TABLESPACE'` reproduced all three refusals. These real
  custom dumps covered unquoted, quoted-with-space and embedded-quote names.
  The actual declarations were checked before the parser refused them.
- `node node_modules/typescript/bin/tsc --noEmit` passed.
- `node node_modules/vitest/vitest.mjs run --config
  vitest.page-backup.config.ts tests/page-backup/locale.trial.ts` passed all
  11 focused trials after the fix.
- The final `node node_modules/vitest/vitest.mjs run --config
  vitest.page-backup.config.ts` passed 64/64 tests, immediately followed by
  `node node_modules/vitest/vitest.mjs run --config
  vitest.page-archive.config.ts`, which passed 34/34 tests. Typecheck preceded
  that serial pair in the same isolated environment.
- `git diff --check`, the staged diff check and `atelier check` passed.

Both dated and matched paths restore all three tablespace name forms after
the source tablespace and its directory have been removed. Full page and
observation rows match, including generated search vectors; matched inventory
fingerprints remain unchanged. Malformed tablespace syntax, invalid value
types, duplicate options/declarations and unknown options are injected only
into the read-only inspection output, with otherwise intact real backup
sets. Both targets' user-table contents and schema inventories remain
unchanged, and the new vault remains absent. Encoding, provider, collation,
character classification and ICU mismatches still refuse. ICU locale and
rules are tested individually against actual ICU metadata; stale target
versions are synthesized only in the disposable catalog. The CLI's fixed
private diagnostic is unchanged.

Teardown stopped and removed the private cluster, including its databases
and tablespace directories, after the initial failing reproduction and after
the passing runs. No disposable locale directories remained after either
check. The named tablespaces were also dropped inside each trial's cleanup.

Limits: this supports the database default only; explicit per-object
placement is neither remapped nor guaranteed. Real dumps were generated by
PG18.7; older split locale syntax is covered as parser input. No production
build, live settings/data, credentials, service operation, external endpoint,
elevated OS operation or network call was used. No review, merge or push was
performed; the item is submitted for an independent reviewer.
