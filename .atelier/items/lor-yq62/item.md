---
schema: atelier.item
schema_version: 3
id: lor-yq62
title: Keep the existing database backup restorable after a switch to dated Markdown
status: building
mission: lor-wogz
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A4b75648e-f2ce-4a68-8f96-71b8164c523a
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T23:55:42.217Z
---

## Goal

The existing local backup runs pg_dump. After someone enables the dated
writer, that dump omits its private Git history and saved editor drafts.
Keep the backup people already run useful after the switch. Make a
successful backup independently restorable without the original vault.

## Ready for review

- [ ] Keep ordinary installations on the daily PostgreSQL dump with the
      existing seven-success retention. When the database has active
      dated ownership, save the matching SQL dump, private Git history,
      working files and recovery state as a verified set. Use the existing
      backup code and writer lock. Keep the SQL restore path clear.
- [ ] Refuse incomplete or mismatched installation settings, a moving
      capture or a missing vault without reporting success or rotating
      the last good backup. A disabled or reversed writer cannot silently
      weaken protection. Keep backups private. Print no titles, bodies,
      tokens, private paths or file names from the vault.
- [ ] Exercise the actual entry point against disposable socket databases
      with a minimal environment and fictional files. Restore to new
      targets after a later edit and an outstanding draft. Check SQL rows,
      receipts, Git history, saved files, status, guard state and a fresh
      client read. Cover the ordinary path, rotation and failure.
- [ ] Document how to verify and restore each form and the limits on
      unsaved buffers and concurrent edits. Run focused tests, typecheck,
      shell syntax and repository checks.

## Scope

Improve the existing backup command. Keep the existing schedule and
service unchanged. No new timers, network targets, vault publications,
live reads, production installation, migrations or owner examples.
Do not erase failed captures, original data or unrelated backup files.
