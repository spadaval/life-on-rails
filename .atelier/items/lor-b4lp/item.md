---
schema: atelier.item
schema_version: 3
id: lor-b4lp
title: Check the source database locale before restoring generated search columns
status: approved
mission: null
labels: []
priority: high
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A03f3cd26-f1f1-4a85-a5ee-787338dc230a
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T07:54:26.836Z
---

## Goal

Restore a backup into a database that can rebuild the same search columns.
A UTF-8 database using the C locale can tokenize non-ASCII words differently
from a UTF-8 database using a Unicode-aware locale. The matched restore only
discovers the mismatch after loading the target. A legacy dated set has no
whole-database inventory to catch it.

## Ready for review

- [x] Check the dump's encoding, locale provider, character classification and
  collation against the actual target before writing any file or loading SQL.
  Check both dated and matched backup sets in `page-backup.mjs restore`.
  Give a usable, private refusal. Never execute dump SQL during this check.
- [x] Prove a mismatch with fictional non-ASCII text in both page and
  observation search columns. Check the target stays empty and the vault
  absent. Exercise the matching case through verification, restore and
  validation, retaining full row fingerprints including generated columns.
- [x] Keep supported existing dumps readable. Explain how to inspect a
  trusted dump, provision a fresh compatible database and check locale
  versions on a replacement host. Document any unsupported combinations.

## Scope

Bound the change to the existing backup tool, focused synthetic tests and
the operator runbook. Do not migrate a database, weaken SQL equality checks,
recompute the backup inventory at restore or change publisher behavior.

## Report

Both original dated and matched restores now reject an incompatible database
before creating verification files, creating the new vault or loading SQL.
The check reads the archived database declaration with `pg_restore
--schema-only --create --file=- --use-list=/dev/null`; the empty TOC selection
omits schema objects and no dump SQL is executed. Encoding, provider,
LC_COLLATE, LC_CTYPE, provider locale and ICU rules must match the connected
target's PG18 catalog. The target's recorded and actual collation versions
must agree. The operator gives a fixed, private refusal with a provisioning
instruction and runbook reference.

The synthetic locale fixture proves different generated page and observation
search columns for fictional accented and non-Latin text under libc C and
C.UTF-8. Both backup formats refuse the mismatched target, leaving its pages,
observations and ownership empty and its vault absent. Matching restores pass
verification, restore and validation with exact full rows and the original
matched fingerprints, including generated columns. The fixture also exercises
real PG18 split libc, builtin, ICU/rules and SQL_ASCII metadata, older explicit
locale syntax and stale target versions. It provisions ordinary owners only
inside its own fresh private Unix-socket cluster and stops and removes that
cluster afterward.

The runbook explains trusted dump inspection and compatible fresh database
provisioning. Locale names compare exactly. Unknown or ambiguous declarations,
escaped E literals and metadata output over 1 MiB refuse. Custom dumps omit
the source libc/ICU runtime version, so cross-host compatibility still requires
saved source version evidence and compatible dictionaries. Existing SQL
equality checks and captured inventories remain the validation gate.

Validation used Node 22.20.0, PostgreSQL 18.7, a private test HOME, explicit
synthetic database URLs and the required disabled-boot environment. All ran
serially using installed local dependencies:

- `node node_modules/typescript/bin/tsc --noEmit` passed.
- `node node_modules/vitest/vitest.mjs run --config vitest.page-backup.config.ts`
  passed all 57 tests, including the 53 existing recovery regressions.
- Immediately afterward, `node node_modules/vitest/vitest.mjs run --config
  vitest.page-archive.config.ts` passed all 34 tests. Recovery's cleanup checks
  preserved the supplied target's exact migration rows, sequence and schema.
- `git diff --check` and `atelier check` passed.

Work is submitted locally for independent review. No production build or live
data was used, and no change was pushed or merged.
