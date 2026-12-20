---
schema: atelier.item
schema_version: 3
id: lor-lzru
title: Restore a source database with a named tablespace without weakening the locale check
status: open
mission: null
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T08:43:06.770Z
---

## Goal

Taken from deferred finding lor-b4lp/1-kv13.1, in .atelier/items/lor-b4lp/reviews/1-kv13.md:

> Finding 1: Useful: Non-default database TABLESPACE in CREATE DATABASE is rejected as a locale error
> Recommendation: defer
>
> In PG 18.7, `pg_dump --format=custom --no-owner --no-acl` (the exact flags used in `scripts/dated-backup.ts`) emits `TABLESPACE = <name>` inside `CREATE DATABASE ... WITH ...;` whenever the source database uses a non-default tablespace (and `pg_restore --no-tablespaces` does not strip it from the archived `DATABASE` declaration). Before this change, `restorePageBackup` restored such a dump cleanly into an empty target on `pg_default` because restore invokes `pg_restore` without `--create`.
>
> In `scripts/page-backup-locale.ts`, `parseDumpLocale` only allows `TEMPLATE`, `ENCODING`, `LOCALE_PROVIDER`, `LOCALE`, `LC_COLLATE`, `LC_CTYPE`, `BUILTIN_LOCALE`, `ICU_LOCALE`, and `ICU_RULES` (and its value pattern does not match double-quoted identifiers), so a database created in a non-default tablespace fails with `PageBackupLocaleError` even when encoding and locale match. This is uncommon in local single-host installations (which use `pg_default`), fails closed safely, and does not block merge; if non-default tablespaces are ever encountered, either accept and ignore `TABLESPACE` (including quoted identifiers) in `parseDumpLocale` or document non-default database tablespaces as unsupported in `docs/page-backup.md`.

## Ready for review

## Scope
