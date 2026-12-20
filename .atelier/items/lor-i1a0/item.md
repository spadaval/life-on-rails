---
schema: atelier.item
schema_version: 3
id: lor-i1a0
title: Commit one inbox append and its phone Note receipt together
status: in_review
mission: lor-7oif
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A273dfb6e-0fed-4c84-9bfd-f97b1cc6f9d0
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T09:19:18.182Z
---

## Goal

An authenticated client can check or submit one Note by ID. The
ordinary inbox append and its receipt either both commit or neither
does. An exact retry can find the first result after a lost reply, a
restart or a later edit.

## Ready for review

- [x] Pin the old duplicate with the remaining-wiki fixture. Exercise the
  real device gate, request validators and SQL. Prove that unknown routes,
  actions and wrong methods cannot invoke capture. Keep the former capture
  contract intact.
- [x] Publish the exact check, save, refusal and receipt shapes. Include
  common digest vectors with Unicode, newlines and punctuation. Reject
  malformed or changed requests. Verify no-store and fixed safe errors,
  including malformed JSON and SQL failures.
- [x] Prove with independent pools that simultaneous same-ID requests
  produce one append and one receipt. Drop a reply, restart, retrieve the
  original version after further edits and submit two identical Notes under
  distinct IDs. Compare the actual body, history, via and source_ref.
  Inject errors between writes and confirm neither side committed.
- [x] After changing instance_id, check and resubmit an accepted request
  using the old instance. Return the original receipt. Reject a missing
  receipt with a stale instance or changed inbox. Verify writer selection,
  damaged guards and SQL rollback. Keep Task, HTTP Ask and the older Note
  path working.
- [x] Apply the additive migration to fresh and previously populated
  disposable databases. Run typechecking, relevant server, device and
  existing capture tests. Document preserving receipts on rollback, page
  archive limits and receiving older backups before new writes.

## Scope

Own the [protocol and durable receipt](../../missions/lor-7oif/decisions.md#decisions).
Include the smallest database change that supports it, a guarded synthetic
fixture and the server contract. Keep the inbox SQL-owned. Leave launcher,
other channels, the Android app and other page writers alone.


## Report

A new phone Note can recover its original acceptance without appending twice.
Contract and implementation commit: `477ba47d741b1548e9cd133475b16d4e44b0a995`.
The exact requests, receipts, fixed errors, common digest vectors and restore
rules are in `docs/phone-note-capture.md` and
`tests/note-capture/digest-vectors.json`.

`POST /device/notes/v1` authenticates through the existing device gate and
validates an exact versioned request. A transaction locks the operation ID,
looks up any receipt first, then locks and checks the ordinary SQL inbox
before `updatePageInTransaction` appends. That transaction inserts the
receipt too. Matching retries return the original acceptance before checking
current instance, inbox or writer. A changed request refuses. The additive
`drizzle/0021_note_receipt.sql` has no foreign keys, historical-version
dependencies, text copies, expiry or cascading deletes.

The mission lead authorized the narrow transaction-aware discovery probe
in `src/server/memory/client.ts` and `pageServing.ts`. The old initializer
would borrow another pool connection while acceptance held one. Registration
still belongs to the pool; this path runs discovery on its transaction.
The installed coordinator excludes root inbox before querying any group.
Existing callers keep their original discovery path.

Verification used `bash tests/note-capture/run.sh all`, with
`LOR_NOTE_NODE_BIN` set to the approved Node bin directory. Typechecking and
110 tests passed sequentially: 47 protocol/access/page-error tests, 11 new
server trials, 3 existing remaining-wiki capture trials, and 49 existing
device/memory database tests. The fixture creates a new private PG18 cluster,
uses only its Unix socket with no TCP, supplies explicit synthetic database
URLs, starts commands with an empty environment and private HOME, and sets
`LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1`. Each fixture was
stopped and removed. No dependency installation was needed.

Evidence from `tests/note-capture/server.trial.ts`:

- The old lost-reply path produces two appends at versions 8 and 9. The new
  concurrent same-ID requests on independent pools produce one append at
  version 8 and one identical receipt. SQL body, history, `via = ui` and
  `source_ref = fictional-phone` match. Two different IDs with identical
  words produce two entries and receipts. Changed text, label or inbox under
  a used ID refuses without a write.
- Discarding the save reply and starting fresh server processes returns the
  original receipt with the old request's instance. Later UI amendments
  remove version 8 and later appends advance the head, but receipt version 8
  survives. Removing history and the inbox, then creating a replacement
  inbox, preserves that acceptance. An unseen stale-instance or old-inbox
  request cannot append.
- Check is read-only and returns no text. Wrong methods, alternate Note
  routes, unknown actions, malformed JSON, noncanonical text, invalid Unicode
  and changed requests cannot invoke capture. Tailscale and Cloudflare gates,
  no-store responses and fixed errors are exercised. SQL errors do not expose
  their injected private words or reach console error logging.
- Injected failures on the version write, page write and receipt write leave
  both append and receipt unchanged. Selected writers and damaged guard
  metadata refuse new acceptance. Existing receipts remain recoverable
  without opening the selected writer. Legacy Note, Task and HTTP Ask keep
  their original results.
- A subprocess reserves four of the default pool's five connections and
  performs acceptance with the fifth. The test has a five-second process
  bound. Removing the transaction probe made it fail with SIGTERM; restoring
  the probe passes. The installed coordinator also passes with unavailable
  group metadata, because it cannot select root inbox.
- Migrations apply to fresh databases and to a fictional populated database
  migrated through 0020 first. Existing pages and history compare equal after
  0021 and a repeat migration. SQL confirms the receipt table has no foreign
  keys. Rollback keeps the table; page archives cannot recover its evidence;
  older full backups need migration and reconciliation before new writes.

Limitations: no Android changes, builds, emulator, HTTP listener, real proxy
identity verification, matched backup restore, phone persistence or UI
recovery were attempted. Those belong to the subsequent mission items.
Nothing touched live settings, existing databases, services, jobs,
credentials or another checkout. No review, merge or push was performed.
The branch is left for the lead's independent reviewer and migration
reconciliation with other work.
