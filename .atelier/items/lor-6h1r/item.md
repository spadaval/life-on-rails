---
schema: atelier.item
schema_version: 3
id: lor-6h1r
title: Review and import one saved topic from a directory outside the application
status: changes_requested
mission: lor-pki9
labels: []
priority: medium
blocked_by:
- lor-zxxk
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A31bccbfd-2f1c-4290-942b-e0506eeec86b
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T04:35:45.862Z
---

## Goal

An author can check and import one disk edit without trusting the current
directory or accidentally publishing the next edit.

## Ready for review

- [x] Provide a standalone `lor-topic` command using only explicit operator
  settings. Document installation and use it from an unrelated directory
  with a minimal environment. Never boot jobs. Print concise status and
  a deliberate, control-safe review of only the selected body changes.
- [x] Bind import to the reviewed base, observed digest, exact slug and
  installation. Recheck under lock. Demonstrate exact newline handling,
  a repeated acknowledgement, a lost reply in a new process and a
  conflicting later edit in either client. Refuse stale, altered, absent,
  unowned or reversed targets, unsafe files and an ambiguous recovery
  without overwriting drafts or importing another page.
- [x] Test an open file session, release and recovery, a nested slug and a
  journal draft beside it. Show how the owner keeps both variants and
  resolves a conflict. Verify journal commands and a new SQL topic still
  use their own paths. No extra authority from local Markdown.

## Scope

Own the author-facing command, launcher, dedicated tests and editor
instructions. Use the installed operator API. Keep application settings
and UI, the journal launcher and scheduled backup unchanged.

## Report

An author can review one saved topic and import exactly those bytes from an
unrelated directory. `scripts/lor-topic.mjs` supports an explicitly installed
symlink and an isolated source-test configuration. It parses only the topic
mode, repository, prefix and local socket database settings, then disables env
loading, jobs and boot before loading the helper. There is no default database,
activation command, arbitrary adapter or application startup.

`status` prints only enrolled slugs, base versions, file state and ownership.
`review` prints the selected relative destination and quoted changed body lines.
It preserves CRLF, LF, BOMs, an absent final newline and empty files, while
escaping terminal and invisible controls. The printed import command includes
the installation, exact slug, base, saved digest and a versioned acknowledgement
of those fields. Altering a target field invalidates the acknowledgement,
including another topic with identical saved bytes. The installed writer
rechecks saved bytes and the current base under its lock. Deterministic
`topic:<ack>` receipts make a new-process repeat succeed as `already-published`
without another page version. Clean acknowledgements retain receipts too.

`claim` resumes only the same session, and `release` requires its ID and clean
bytes. Import releases only the selected topic's session. A competing app save,
a newer file save, missing/invalid/unsafe files, unenrolled topics, missing
guards, reversal and ambiguous pending recovery refuse without replacing a
draft. Observation uses the installed API and can resume durable publication
metadata. It does not approve or complete pending file installation. Recovery
remains an explicit operator decision. The test resolves retained racing copies
from another directory, finishes the already-published file, then deliberately
reviews and imports the retained variant. Both variants remain in history or
private recovery copies.

`docs/lor-topic.md` covers installing the launcher, keeping both clients'
variants, exact acknowledgement retries, sessions, source isolation and recovery.
The recovery invocation names an absolute tsx loader, so dependency resolution
works outside the checkout. The existing operator document keeps its original
opening and gains only a later author-helper link. The journal helper, shared
publisher, application settings/startup/UI, backup and package scripts are
unchanged.

The first review found that the helper could report a clean base while SQL
still held an older version. I reproduced that after file publication and
after an interrupted SQL projection. The installed operator now reports
whether its locked observation agrees across Git, SQL and file records.
Every author command checks this before accepting a base. The same check
covers review of a missing or invalid file. The launcher also refuses a
missing explicit settings file even if the shell supplies all four settings.
Both cases failed before the fix in `f65e620f`.

On PostgreSQL 18 with a disposable socket cluster, the serial suites passed
16 helper tests, 46 installed writer tests, 11 journal helper tests and 443
unit tests. TypeScript, launcher syntax, whitespace and Atelier checks passed.
The helper tests cover a discarded successful reply and a fresh-process
retry, exact saved bytes, nested targets, changed acknowledgements, competing
app and file saves, sessions, journal isolation, new SQL topics and all four
publication interruptions. The updated operator and helper still need a
second review. The integrated build and browser rehearsal belong to
`lor-b29s`. No live workspace or database was used.

### Responses

- 1-13wo.1: fixed in f65e620f1d86da2038f86d93b7d9ac2abd3ca493
