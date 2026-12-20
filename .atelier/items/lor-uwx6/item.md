---
schema: atelier.item
schema_version: 3
id: lor-uwx6
title: Restore both page histories and unimported drafts from the scheduled backup
status: changes_requested
mission: lor-pki9
labels: []
priority: medium
blocked_by:
- lor-zxxk
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Ac04780c0-bdf9-489b-9ab5-09d657eeff7e
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A5ba8dca4-26b9-4e7f-bbff-5bdec608987a
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T04:35:45.416Z
---

## Goal

An owner can recover the journal and installed topics from a scheduled
capture after losing the checkout. Reversed topics keep later SQL edits.

## Ready for review

- [x] Extend the real scheduled entry point, including settings loading and
  retention, under the [capture contract](../../missions/lor-pki9/decisions.md#capture-and-reverse-under-the-same-ownership-rules).
  Hold both locks in order before touching page tables. Test a concurrent
  save and verify the capture represents one consistent ordering.
- [x] Capture normal, pending-publication and inactive states with saved drafts,
  session and recovery bytes. Verify inventories, permissions and all
  candidate refs before marking the set complete. Exercise changed files
  and missing, partial or wrong settings before and after reversal. Preserve
  previous backups and refuse any accidental SQL-only success.
- [x] Restore with no source checkout, including a relocated database and
  vault. Validate the pair before serving, compare both groups, unrelated
  SQL, sparse history and receipts, reject missing or mismatched pieces,
  then recover pending edits and save again. Prove a journal draft and
  open session survive, and a post-reversal SQL edit remains authoritative.
- [x] Provide a repeatable recovery command and operator recipe. Run the
  existing scheduled, SQL-only and dated recovery checks and exercise an
  old dated set without requiring the new topic files.
- [x] Replace the interim production refusal under both locks. Cover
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


## Report

The scheduled command now captures installed topics and the journal as one
private matched set. A restored inactive topic group keeps newer SQL edits.
The operator can verify a set without either source, restore it to an empty
independent database and new vault, and validate that copy before serving.

### Implementation

- `scripts/backup-postgres.sh` remains the service entry. Its loader reads
  both groups' settings and discovers active or inactive SQL ownership under
  topic-then-dated locks before choosing SQL-only, dated or matched capture.
  Trial ownership and absent, partial, wrong or contradictory settings refuse.
  SQL-only keeps seven successes; dated/matched sets and earlier SQL dumps
  remain retained. A failure never qualifies or rotates a successful set.
- `scripts/page-backup.ts` captures both bundles, all candidates, markers,
  working files, recovery copies, sessions and controls. The database dump
  and row inventory import the same exported snapshot. Full history and
  before/after file checks gate the top-level completion marker.
- `scripts/page-backup.mjs` provides `verify`, `restore` and `validate`.
  Restore verifies the captured source identities and SQL before rebinding
  both copied controls, the topic marker and directory identities. It never
  projects frozen Git over current SQL. Local anchored exclusions and
  effective ignores precede private file placement; the new index is empty.
  Forced row-security filtering refuses the emptiness check and inventory.
- `docs/page-backup.md` describes settings, retention, exact command flags,
  offline recovery and the older dated-only route. The dated runbook links
  it. The shared writer, serving registration, author command, package
  scripts and installation runbook remain unchanged.

### Validation

All checks use the explicitly provided disposable PostgreSQL instance, private
synthetic homes, disabled env/jobs/boot and one worker. No build or live
service was used. The focused fixture checks unchanged public/Drizzle schema
and restores the target's original migration rows and sequence at cleanup,
including an empty journal. The parent supplied independently verified
migration metadata for the pre-provisioned schema after archive setup exposed
its absent journal; no actual migrations or elevated role were used to repair
that metadata.

- `vitest.page-backup.config.ts`: 15 focused checks. Covers lost replies,
  sparse history, pending candidates and recovery bytes, both active draft
  sessions, simultaneous pending heads, saves after recovery, queued writes,
  unrelated SQL changing after the snapshot, moving editors, settings before
  and after reversal, env-file precedence, private permissions/ignores,
  artifact omissions, inactive relocation and old dated-only CLI restore.
  A forced-RLS hidden target row survives refusal. The source vault is moved
  away and new source SQL connections are denied during matched restore.
- Existing configurations: installed topic 46, dated writer 103 (including
  scheduled SQL retention/recovery), topic writer 27, mixed writer 37,
  matched recovery 1, memory 21 and pure 443 checks passed serially.
- Final backup suite (15) followed immediately by page archive (34) and
  `tsc --noEmit` passes. This final run includes source-SQL connection denial.
  The focused cleanup passed with both empty and populated migration journals.
  There are 727 passing checks across the requested focused/existing suites.
- `git diff --check`, `bash -n scripts/backup-postgres.sh` and
  `atelier check --staged` pass.

### Operator interface and limits

Run `node scripts/page-backup.mjs verify --source "$SET"`. Restore uses the
same `--source` plus explicit `--database-url` and `--repository`, and
`--confirmation 'restore page backup into this empty database and new vault'`.
Run `validate` with those three location flags before opening writers. These
commands also accept original format-1 dated sets without topic artifacts.
A nested dated folder from a matched set refuses on its own.

Restore requires all target user tables empty, including migration metadata,
and drained clients. It never provisions databases or removes an existing
vault. Partial attempts remain inspectable. External editor buffers are not
captured; drain editors for guaranteed capture. Pending publications require
explicit reconciliation and reviewed file recovery after validation. Older
dated sets lack the new independent whole-database row inventory. Independent
review and integrated production verification belong to the parent; no
serving/deployment claim is made here.
