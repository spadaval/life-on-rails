---
schema: atelier.item
schema_version: 3
id: lor-b4lp
title: Check the source database locale before restoring generated search columns
status: building
mission: null
labels: []
priority: high
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A03f3cd26-f1f1-4a85-a5ee-787338dc230a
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

- [ ] Check the dump's encoding, locale provider, character classification and
  collation against the actual target before writing any file or loading SQL.
  Check both dated and matched backup sets in `page-backup.mjs restore`.
  Give a usable, private refusal. Never execute dump SQL during this check.
- [ ] Prove a mismatch with fictional non-ASCII text in both page and
  observation search columns. Check the target stays empty and the vault
  absent. Exercise the matching case through verification, restore and
  validation, retaining full row fingerprints including generated columns.
- [ ] Keep supported existing dumps readable. Explain how to inspect a
  trusted dump, provision a fresh compatible database and check locale
  versions on a replacement host. Document any unsupported combinations.

## Scope

Bound the change to the existing backup tool, focused synthetic tests and
the operator runbook. Do not migrate a database, weaken SQL equality checks,
recompute the backup inventory at restore or change publisher behavior.
