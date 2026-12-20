---
schema: atelier.item
schema_version: 3
id: lor-ad24
title: Check 48 private note paths in six Git commands instead of 270
status: building
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T11:49:17.950Z
---

## Goal

Waiting for a Note save currently means checking the same private
paths in hundreds of child processes. A retry on a small fictional
collection spent more than five seconds in the server. Keep checking
every selected path, with a fixed number of Git commands for a read
of the whole inventory. Preserve the stricter boundaries where an
author can lose a draft.

## Ready for review

- [ ] Read a small and a large settled inventory with the same number
  of Git protection commands. Exercise original and admitted files on
  nested paths, through the file adapter, from outside the checkout.
  Include a measured command count and distinguish it from elapsed time.
- [ ] Refuse a batch if just one entry becomes tracked or visible, even
  if Git exits successfully. Check both subtrees and repeat after a
  healthy read so no result can leak across calls. Keep original topic
  and dated scopes, literal excludes, non-aliased paths, saved folder
  identity, recovery and draft protections intact.
- [ ] Run the installed writer and affected backup, serving, archive
  and dated tests against disposable fixtures. Keep the checks before
  and after file mutations. Change no wire format, receipt or writer
  authority, production settings or data.

## Scope

Keep the change in the file adapter, path checks and tests. Count a
full adapter verification only. Other commands that read Git objects
and durable writes have their own checks. Use only fictional data in
a private environment. Coordinate with the parallel serving work.
