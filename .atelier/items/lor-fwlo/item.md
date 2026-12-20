---
schema: atelier.item
schema_version: 3
id: lor-fwlo
title: Verify the journal socket as an ordinary database owner
status: approved
mission: lor-wogz
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A53fecc5c-9771-443a-96c4-80387bd9c29c
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T00:40:00.501Z
---

## Goal

Inspect, activate, serve, back up and restore journals under an ordinary
PostgreSQL database owner. The connection check currently needs a setting
that PostgreSQL 18 hides from this role. A socket-only rehearsal with the
database owner must work without a monitoring role or elevated rights.

## Ready for review

- [x] Reproduce the refusal on an unprivileged owner. Verify the actual
      server and requested socket before access. Reject mismatched clusters
      or databases, TCP, redirects and a symlink of a socket file. Keep
      ordinary socket directory aliases and normal privileged checks working.
- [x] Exercise the production configuration shape and archive, journal,
      backup and receipt paths on disposable peer-authenticated sockets.
      Check that the role remains unprivileged. Keep diagnostics private.
- [x] Cover the refusal and fix in durable tests. Document the proof, limits,
      supported environment and reproduction commands.

## Scope

Fix the shared identity check. No grants, server setting changes, schema
changes or exception for one database. Use only fictional, isolated copies.
Preserve the supported read-only archive path and explicit enrollment.

## Report

The shared preflight now verifies an ordinary PostgreSQL 18 owner without
monitoring grants. Reproduced the original `42501` refusal on PostgreSQL
18.7: `current_setting('unix_socket_directories')` is forbidden and
`pg_settings` omits its row. The preflight uses the scalar settings query
and preserves directory matching when the setting is visible. `lstat`
requires a real socket file, refusing file symlinks while allowing directory
aliases.

When the setting is hidden, a separate explicit read-only peer connection
must observe a new random 64-bit shared transaction advisory lock absent,
then present on the inspected backend. The match includes the backend PID,
database, complete key, key namespace, lock mode and grant. It does not rely
on matching names, PIDs or stale backend metadata alone. The proof requires
one additional connection slot and a trusted local socket directory. It
does not authenticate a hostile proxy controlling that directory. Query
errors propagate; lock contention refuses without waiting or retrying.
The peer closes and the lock ends at transaction commit or rollback.

Added 14 pure and 6 real-socket regressions. These cover the hidden and
visible setting paths, wrong-server metadata with coincident PIDs, stale
signals, actual missing signals on a live backend, mismatched databases,
TCP/port refusal, socket-file links, directory aliases, ambient libpq
settings, read-only transactions, error propagation and lock cleanup.
Visible privileged settings were modeled in pure tests; no alternate or
privileged login was used. The runbook documents the proof, environment,
limits and reproduction commands in `docs/page-archive.md`, linked from
`docs/lor-journal.md`.

Validation on the dedicated ordinary peer-authenticated PostgreSQL 18.7
fixture: `pnpm test` passed 439 tests; `pnpm test:page-archive` passed 34;
`pnpm test:dated-writer` passed 103. The dated suite exercised enrollment,
serving, journal imports, receipts, production-style launcher configuration,
SQL-only and dated backups, restoration and reversal. `pnpm typecheck`,
`atelier check` and `git diff --check` passed. An initial archive run hit the
fixture's disk quota; after the lead moved its storage, the full suite
passed without test skips or retry changes.

Only the five assigned disposable databases and synthetic temporary files
were used. The three pre-migrated databases received no migrations. No
schema or default-app implementation changes, grants, server setting changes
or live actions were made. The login remained without superuser,
role/database creation, replication, bypass-RLS or monitoring rights.
Production build, integrated adoption exercise and independent review
remain with the lead as assigned. Nothing was pushed or merged.
