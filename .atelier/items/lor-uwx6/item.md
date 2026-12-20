---
schema: atelier.item
schema_version: 3
id: lor-uwx6
title: Restore both page histories and unimported drafts from the scheduled backup
status: building
mission: lor-pki9
labels: []
priority: medium
blocked_by:
- lor-zxxk
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Ac04780c0-bdf9-489b-9ab5-09d657eeff7e
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T04:35:45.416Z
---

## Goal

An owner can recover the journal and installed topics from a scheduled
capture after losing the checkout. Reversed topics keep later SQL edits.

## Ready for review

- [ ] Extend the real scheduled entry point, including settings loading and
  retention, under the [capture contract](../../missions/lor-pki9/decisions.md#capture-and-reverse-under-the-same-ownership-rules).
  Hold both locks in order before touching page tables. Test a concurrent
  save and verify the capture represents one consistent ordering.
- [ ] Capture normal, pending-publication and inactive states with saved drafts,
  session and recovery bytes. Verify inventories, permissions and all
  candidate refs before marking the set complete. Exercise changed files
  and missing, partial or wrong settings before and after reversal. Preserve
  previous backups and refuse any accidental SQL-only success.
- [ ] Restore with no source checkout, including a relocated database and
  vault. Validate the pair before serving, compare both groups, unrelated
  SQL, sparse history and receipts, reject missing or mismatched pieces,
  then recover pending edits and save again. Prove a journal draft and
  open session survive, and a post-reversal SQL edit remains authoritative.
- [ ] Provide a repeatable recovery command and operator recipe. Run the
  existing scheduled, SQL-only and dated recovery checks and exercise an
  old dated set without requiring the new topic files.
- [ ] Replace the interim production refusal under both locks. Cover
  the [settings table](../../missions/lor-pki9/decisions.md#settings-after-a-switch)
  and retain trial refusal. Rebind both restored controls, including an
  inactive topic control, only on verified copies. Install and verify
  local Git exclusion before writing either group's destinations. Test
  missing protection and confirm the restored index is clean.

## Scope

Own scheduled backup and restore code, dedicated test config, fixtures,
operator recovery instructions and any file-capture helpers outside the
shared writer. Avoid modifying shared app registration or user commands.
Keep backup test targets explicitly disposable and isolated.
