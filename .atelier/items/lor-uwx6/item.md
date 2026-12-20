---
schema: atelier.item
schema_version: 3
id: lor-uwx6
title: Restore both page histories and unimported drafts from the scheduled backup
status: in_review
mission: lor-pki9
labels: []
priority: medium
blocked_by:
- lor-zxxk
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Ac04780c0-bdf9-489b-9ab5-09d657eeff7e
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A5ba8dca4-26b9-4e7f-bbff-5bdec608987a
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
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

Scheduled recovery preserves both page histories, drafts, sessions and newer
SQL after reversal. Restore now recreates recorded empty topic directories
and refuses corrupt or inconsistent file state before writing either target.
Original controls, SQL projection and active guards must verify before either
restored control is rebound.

### Changes and review findings

All five findings in `1-b55y` held. The two useful findings were fixed too.

- `1-b55y.1`: Restore creates the constrained directory inventory even when
  no working file remains below a nested directory. A nested sole topic
  interrupted after displacement and a deleted nested working file both
  restore. Missing visible files remain drafts; recovery copies survive.
- `1-b55y.2`: Topic settings must all be unset without SQL topic ownership.
  Every installed journal requires its explicit matching `git` or `off`
  mode, including dated-only reversal. A trial vault marker refuses. A
  prepared topic marker without a ref is harmless; a published topic ref
  without its SQL ownership refuses instead of qualifying a dated set.
- `1-b55y.3`: Both capture and offline verification parse persisted file
  state and validate revision progress, synchronized inventories, pending
  base/target digests and prefix-confined directory names. Missing, corrupt,
  stale or inconsistent state refuses before COMPLETE. Offline verification
  requires strict metadata, the expected SQL table inventory and writer
  schemas, and binds the source database and vault identities to the topic
  marker. History shares the publisher's strict manifest, marker and version
  sequence validators. After loading SQL, restore checks original controls,
  inventory, active guards, marker and SQL membership/projection inside the
  locked transaction before changing either control or file identity.
- `1-b55y.4`: Restore checks canonical parent and absent destination before
  mkdir. Trailing slashes and symlinked parents leave no new vault. Validation
  requires the entire Git index empty, including unrelated staged files.
- `1-b55y.5`: SQL inventory uses cursor batches of 128 and incremental hashes,
  retaining the existing deterministic hash format. Artifact hashing streams
  too. The regression compares the original hash across 300 synthetic rows
  and restores the captured rows.

The scheduled shell entry point, SQL-only retention, old dated backup format,
refs and private paths remain compatible. Publication policy is shared rather
than duplicated: the only changes in `page-writer-core.ts` export `Manifest`,
`Marker` and `verifyTopicHistory`. `dated-files.ts` exports the shared strict
`parseDatedFileState(bytes, prefix, topic)` parser. No publisher resume,
serving, author facade, journal CLI or package-script behavior was changed.

### Pending publication boundary

File state can name the visible ref or its direct Git parent while SQL is
behind. A prepared successor whose ref has not moved requires complete file
state at the visible ref and no pending file. Any pending file must identify
the visible revision and matching base/target bodies. A state older than a
completed SQL projection refuses.

The owner's successive-interruption case, SQL A, ref B, marker [B,C], with B
files synchronized, satisfies these rules and is captured without source
mutation. Both B and C are bundled. Publisher resume must install C using
B as its file base while applying the SQL diff from A. The owner is handling
that publisher change and its multi-interruption regression separately; this
branch neither implements nor claims that resume fix.

### Validation

All checks run serially on the supplied PG18 `backup-pg` socket and three
synthetic databases, with a temporary HOME, Node 22, disabled env/jobs/boot,
and installed dependencies. The fixture preserves migration rows and sequence
and verifies unchanged public/Drizzle schema after every focused test.

- `vitest.page-backup.config.ts`: 45 passing checks, including 30 added cases
  for the review findings and independent recovery evidence. Immediately
  followed by `vitest.page-archive.config.ts`: 34 passing checks.
- Existing regressions: installed topic 46, dated writer 103, topic writer 27,
  mixed writer 37, matched recovery 1, topic memory 21 and pure 443.
- Total: 757 passing checks. `node node_modules/typescript/bin/tsc --noEmit`,
  `git diff --check`, shell syntax and `atelier check --staged` pass.

No live service, real data, production build, external contact, agent launch,
new checkout, push or merge was used. Independent review and integrated
production verification remain with the owner. Local submit requests a new
review and leaves `lor-uwx6` checked out.

### Checking the captured names before completion

After round two, a Linux filename with a literal backslash exposed a
difference between capture and verification. The scheduled command
certified extra drafts in the day, week and nested topic directories
that the restore command would refuse. `5eb1311c` uses the same check in
both places. The reader also decodes filenames strictly so an invalid
byte cannot hide a second draft with the same displayed name.

On the revised tree, 49 backup checks passed, followed by 34 archive
checks. All three invalid names refused without a new completion marker
or a change to the file. Each supported replacement name restored the
same bytes. The two filenames that would have collided on decoding
both survived the refusal. TypeScript and whitespace checks passed.

### Operator contract and limits

The operator interfaces remain `verify`, `restore` and `validate` in
`scripts/page-backup.mjs`, documented in `docs/page-backup.md`. Matched restore
requires both a distinct database locator (socket, port and database name)
and a distinct canonical vault path. Every target user table must be empty,
including migration metadata; the vault must be absent and its parent
canonical. Both requirements are checked before either target is written.

Legacy dated-only sets contain no source database locator and bind no vault
path. A fresh absent vault at the lost path is allowed; there is no late
path-only refusal after the targets were written. Nested dated sets from
matched captures still refuse without the topic artifacts.

Offline verify checks files, history, required schemas and metadata without
a database. SQL contents and active guards are checked after dump restore
but before rebinding; a refusal leaves the restored original identities for
inspection. Drain restore clients and external editors. Partial attempts
remain private and inspectable. Unsaved editor buffers are not captured.
Pending file recovery and draft import still require explicit operator review.

### Responses

- 1-b55y.1: fixed in 9b4a191cee8a815cfd0291050824d25cd6970097
- 1-b55y.2: fixed in 9b4a191cee8a815cfd0291050824d25cd6970097
- 1-b55y.3: fixed in 9b4a191cee8a815cfd0291050824d25cd6970097
