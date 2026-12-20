---
schema: atelier.item
schema_version: 3
id: lor-fwlo
title: Verify the journal socket as an ordinary database owner
status: building
mission: lor-wogz
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A53fecc5c-9771-443a-96c4-80387bd9c29c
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

- [ ] Reproduce the refusal on an unprivileged owner. Verify the actual
      server and requested socket before access. Reject mismatched clusters
      or databases, TCP, redirects and a symlink of a socket file. Keep
      ordinary socket directory aliases and normal privileged checks working.
- [ ] Exercise the production configuration shape and archive, journal,
      backup and receipt paths on disposable peer-authenticated sockets.
      Check that the role remains unprivileged. Keep diagnostics private.
- [ ] Cover the refusal and fix in durable tests. Document the proof, limits,
      supported environment and reproduction commands.

## Scope

Fix the shared identity check. No grants, server setting changes, schema
changes or exception for one database. Use only fictional, isolated copies.
Preserve the supported read-only archive path and explicit enrollment.
