---
schema: atelier.item
schema_version: 3
id: lor-6h1r
title: Review and import one saved topic from a directory outside the application
status: building
mission: lor-pki9
labels: []
priority: medium
blocked_by:
- lor-zxxk
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A31bccbfd-2f1c-4290-942b-e0506eeec86b
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T04:35:45.862Z
---

## Goal

An author can check and import one disk edit without trusting the current
directory or accidentally publishing the next edit.

## Ready for review

- [ ] Provide a standalone `lor-topic` command using only explicit operator
  settings. Document installation and use it from an unrelated directory
  with a minimal environment. Never boot jobs. Print concise status and
  a deliberate, control-safe review of only the selected body changes.
- [ ] Bind import to the reviewed base, observed digest, exact slug and
  installation. Recheck under lock. Demonstrate exact newline handling,
  a repeated acknowledgement, a lost reply in a new process and a
  conflicting later edit in either client. Refuse stale, altered, absent,
  unowned or reversed targets, unsafe files and an ambiguous recovery
  without overwriting drafts or importing another page.
- [ ] Test an open file session, release and recovery, a nested slug and a
  journal draft beside it. Show how the owner keeps both variants and
  resolves a conflict. Verify journal commands and a new SQL topic still
  use their own paths. No extra authority from local Markdown.

## Scope

Own the author-facing command, launcher, dedicated tests and editor
instructions. Use the installed operator API. Keep application settings
and UI, the journal launcher and scheduled backup unchanged.
