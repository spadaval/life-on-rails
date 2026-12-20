---
schema: atelier.item
schema_version: 3
id: lor-lzru
title: Restore a source database with a named tablespace without weakening the locale check
status: building
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A5f338b80-cc13-4f0e-9d6b-117ff1de7a36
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

- [ ] Reproduce the refusal with a disposable PostgreSQL 18 custom dump.
  Test unquoted and quoted database tablespace names, including an embedded
  quote. Compare the actual declaration and matching locale. No source
  storage location is required on the destination.
- [ ] Verify both dated and matched restore paths. Retain refusal before
  either target changes on malformed or duplicate options, an unknown
  option, mismatched encoding, provider, locale, rules or an invalid
  target collation version. Keep diagnostics private.
- [ ] Document the storage assumption. Run typecheck and the backup suite
  followed immediately by the archive suite on synthetic databases. Check
  that newly created databases and storage are cleaned up on failure.

## Scope

Keep parsing the archived declaration as data. Never execute it, create
a database from a dump or copy its tablespace locations. Support the
database default only. Do not assume arbitrary per-object placement or
change permissions, writer formats, locale comparisons or ownership.
Use only disposable Unix-socket fixtures and local PostgreSQL binaries.
No live database, services, configuration, network calls or heavy build.
