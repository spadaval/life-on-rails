---
schema: atelier.item
schema_version: 3
id: lor-ad24
title: Check 48 private note paths in six Git commands instead of 270
status: in_review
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

- [x] Read a small and a large settled inventory with the same number
  of Git protection commands. Exercise original and admitted files on
  nested paths, through the file adapter, from outside the checkout.
  Include a measured command count and distinguish it from elapsed time.
- [x] Refuse a batch if just one entry becomes tracked or visible, even
  if Git exits successfully. Check both subtrees and repeat after a
  healthy read so no result can leak across calls. Keep original topic
  and dated scopes, literal excludes, non-aliased paths, saved folder
  identity, recovery and draft protections intact.
- [x] Run the installed writer and affected backup, serving, archive
  and dated tests against disposable fixtures. Keep the checks before
  and after file mutations. Change no wire format, receipt or writer
  authority, production settings or data.

## Scope

Keep the change in the file adapter, path checks and tests. Count a
full adapter verification only. Other commands that read Git objects
and durable writes have their own checks. Use only fictional data in
a private environment. Coordinate with the parallel serving work.

## Report

A single read through the installed file adapter now makes six Git
calls for either two or 48 notes. The same test at `37ed0827` measured
17 and 270. These are real Git calls during one `verify` operation,
counted by [the regression test](../../../tests/installed-topic-writer/protection.test.ts).
They do not measure a full save, startup, SQL or elapsed time.

Both before and after scanning, the adapter checks the checkout,
the index and every requested path. Git can exit successfully even
if it ignored only some of the paths. The check sends the complete
NUL-delimited list, including the roots, and accepts only that exact
list in reply. The test changes one effective ignore rule and then
force-stages one file, after a healthy read in each subtree. Both
the old and new code refuse those cases. The two command-count tests
fail on the old code and pass at `be140d73`.

The batch applies to read-only verification and preflight. Writes
still check each destination. An admitted slug always includes the
authored tree in the checks. No result is reused in another call.
Folder identity, literal excludes, private file rules, receipts and
recovery formats are unchanged. File and directory checks still grow
with the inventory, and Git publication still builds trees.

### Checks

I ran the following serially against three disposable PostgreSQL 18
databases at migration 0021 with a private home and temporary directory,
disabled jobs and boot, and `LOR_ENV_FILE=/dev/null`. The command for
each suite was `node node_modules/vitest/vitest.mjs run --config`
followed by its configuration below, with a file argument for the
focused checks.

- `vitest.installed-topic-writer.config.ts` with
  `tests/installed-topic-writer/protection.test.ts` passed all four.
- `node node_modules/typescript/bin/tsc --noEmit` passed.
- `vitest.installed-topic-writer.config.ts` passed 158, including
  those four. The immediate `vitest.page-archive.config.ts` run
  passed 34.
- `vitest.dated-writer.config.ts` passed 110.
- `vitest.installed-page-serving.config.ts` passed 38.
- `vitest.page-backup.config.ts` passed 64, followed immediately
  by 34 in `vitest.page-archive.config.ts`.
- `vitest.config.ts` with `tests/topic-admission.test.ts` passed 24.

This item makes no release, browser or live installation claim.
