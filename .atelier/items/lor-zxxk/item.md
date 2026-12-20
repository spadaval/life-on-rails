---
schema: atelier.item
schema_version: 3
id: lor-zxxk
title: Adopt a frozen topic history beside an active journal and reverse the latest edits
status: changes_requested
mission: lor-pki9
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Ac3781934-1935-4f51-b711-6b6e7e3595ba
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T04:35:37.752Z
---

## Goal

An operator can inspect, adopt, edit and return existing topics to SQL
without changing the installed journal. Demonstrate a complete save and
reopen from the operator interface before handing it to the other items.

## Ready for review

- [x] Implement the [installation contract](../../missions/lor-pki9/decisions.md#decisions)
  on an isolated local database with an active dated installation. Show
  inspect, explicit pinned activation, status, reconcile, update, sessions,
  reviewed file import, reversal and reopen. Keep the trial isolated.
  Demonstrate that a non-test database name is accepted by the production
  validator without relaxing the test harness or using personal data.
- [x] Accept absent or identical files, including a nested topic. Refuse changed
  inventory or pins, unsafe paths, symlinks, hard links, tracked or
  unprotected files, overlapping prefixes, unrelated controls and a changed
  marker or ref. Verify journal identity and preserve the worktree, index,
  other refs and saved drafts through success and refusal.
- [x] Protect membership, text, version and provenance through complete trigger
  and function checks. Reject old SQL writes and a stale writer. Verify
  a title change, CRLF, Unicode, sparse versions, microseconds and both a
  head and historical body above 128 KiB. New topics remain writable in SQL.
- [x] Interrupt enrollment, file installation and later saves around marker,
  ref, files, projection, commit and reply. Reopen in a fresh process,
  reconcile idempotently or prove a documented safe recovery when the first
  SQL installation rolled back. Exercise matching and mismatched operation
  IDs and a raced disk save. Preserve all bytes and recovery copies.
- [x] Refuse reversal with unresolved drafts or sessions. Reverse only topics,
  edit them in SQL, keep old handles refused and save in the journal.
  Publish a typed operator API and commands for the next items. Verify
  the ordinary journal and trial suites still pass.
- [x] Apply the [shared-vault checks](../../missions/lor-pki9/decisions.md#installation-and-serving-boundaries).
  Reject a subset, a second Git directory or missing exclusion. Prove
  both Git and working paths. Verify journal identity during adoption
  only. Reopen a topic with the journal marker absent and vice versa.
- [x] Exercise [file recovery and interim safeguards](../../missions/lor-pki9/decisions.md#recovery-and-intermediate-releases).
  Show files-status, a pinned resolve-files after a race, guard repair
  and removal, and explicit rebuild. Block stale production reads and
  prove the scheduled entry point refuses either topic schema before
  any incomplete backup or rotation. Take both locks in order.

## Scope

Own the common publisher, installed topic adapter, controls and low-level
operator commands, tests and reference. Reuse the dated implementation
where safe. Preserve its persisted format. Provide explicit hooks for
the serving coordinator, file review and backup, including pending ref
recovery. Include the temporary refusal checks in the app and scheduled entry
point. Leave full registration, matched capture and user-facing file
commands to the dependent items.

## Report

Existing eligible topics now have an installed Git publisher beside the active
journal. The operator freezes the complete inspected ID/slug inventory and
content/history pin, preserves the journal and unrelated checkout state, supports
nested topic bodies at exactly `<prefix>/<slug>.md`, and returns only the latest
topics to SQL on reversal. The dated and disposable trial formats remain readable.

The implementation shares publication, receipts, sessions and the file-recovery
journal. Production topics have distinct version-2 SQL control, marker and file
state, an installation/database-bound manifest, persisted Git/private-directory
identity checks and an anchored local Git exclusion check on every relevant
operation. The operator accepts absent or exact single-link working files and
refuses unsafe, tracked, aliased or conflicting destinations. Initial control
commit precedes publication; fresh opens recover process loss across marker,
ref, file, projection and commit boundaries. A rolled-back first control transaction
leaves no ownership or ref and can be explicitly inspected and activated again.

Reviewed file imports bind installation, slug, base and digest, reject changed
bytes and retain matching operation receipts. File status works during pending
installation, including a raced first enrollment before SQL has a baseline or
projection. Recovery verifies that initial Git publication against the enrollment
pin and unchanged SQL before exposing it for resolution. Pinned resolution retains
displaced copies and completes the already-published file; an operator can explicitly put a chosen retained copy
back in the working file, then review/import it. No recovery step silently
publishes those bytes. Reversal refuses drafts or sessions, preserves the inactive
control, rejects stale handles and leaves the journal writable. Guard repair
restores both function and triggers after verification. Guard removal is
inactive-only. Explicit rebuild/rebinding was proved on a copy with the source
checkout unavailable; it does not overwrite drafts or mutate the source.

The interim app gate runs before an existing dated registration can hide topic
ownership. It refuses active installed mixed/topic/Notes reads without falling
through the old dated-only Notes fallback. The existing scheduled entry refuses
production and trial topic schemas, active or inactive, under topic-then-dated
locks before writing or rotating backup files. These are deliberate stopgaps for
the serving and full-backup items, not a live-deployment solution.

The typed API, low-level commands, coordinator and pending-capture hooks,
reusable guarded synthetic fixtures and deployment/recovery contract are in
`docs/installed-topic-writer.md`. `InstalledTopicWriter` lives in
`scripts/installed-topic-writer.ts`; author-facing commands and full serving,
registration and backup remain in the dependent items. The first deployment
requires a verified journal in the same canonical regular checkout, disjoint
prefixes, an exact local exclusion and explicitly configured topic mode,
repository and prefix. Drain old clients before adoption/reversal/relocation.

Validation uses only the three supplied `wiki_catalog_*_test` databases on
`/tmp/os-routing.6wpTxXxx/ordinary-pg/socket`, serially, with disabled env loading,
jobs and boot. Fixtures use fresh synthetic repositories and scheduled-command
checks use fake HOME. Production ordinary-name validation also has an independent
pure test which imports no reset helper and opens no database. No live settings,
operator folders, services, heavy build, agent, push or merge was used.

A fake-HOME invocation of the host `pnpm` shim unexpectedly attempted its Vite+
Node-runtime bootstrap and failed while unpacking before checks ran. Later runs
use the already-installed absolute Node binary and local TypeScript/Vitest
entrypoints with fake HOME and a PATH that excludes that shim. This is recorded
rather than described as a network-free execution from the outset.

The serial topic-client regression exposed a fixture isolation defect: it
truncated only pages while asserting a singleton non-page fuzzy-search result.
Its reset now checks the explicit synthetic pair and connection identity, then
clears the synthetic public tables so preceding archive/memory runs cannot leak
records into it. The interim gate also explicitly preserves active registered
trials and inactive trial reversal.

The first round passed 37 installed-topic checks, dated writer/journal/backup
103, disposable topics 27, mixed writer 37, matched recovery 1, archive 34,
unchanged memory 21, and pure functions 443 (49 files). TypeScript, `atelier check`
and `git diff --check` pass. The new suite also refuses an unsafe fixture
configuration before application imports. The ordinary production validator test is independent
of DB/reset fixtures. The installed suite exercises all operator operations,
same-vault drafts, process kills, pending enrollment recovery, exact published
paths, source-unavailable rebuild and the interim normal/scheduled refusals.

No live deployment or full backup was attempted. The next items should replace the deliberately temporary
read/backup gates using the documented coordinator/capture hooks and preserve
inactive control and settings when adding matched restore.

### After independent review

Topic setup leaves a pending journal save for the journal operator. I
reproduced a missing working draft during both inspection and activation,
after interrupting a save at each publication boundary. The four cases now
refuse without changing any reference, marker, working file, private file
state or SQL row. The same read-only check applies to rebuilding topics.

A title-only trigger failed to protect a body change. Verification now
checks for an empty column filter. Membership uses the archive's sort
order. An ICU fixture which orders `aa` after `ab` now reads and reverses
successfully. The history check refuses a descendant that drops an imported
version despite retaining its receipt. It shares the editor's amendment
rule and write time so genuine rapid edits still combine.

Relocation requires every enrolled working file. It replaces the directory
identities with those of the new checkout. A reversed group remains visible
to recovery after guard removal. Draft review refuses until the file state,
Git and SQL agree. The nested import test recovers the receipt without
releasing another file's session. The coordinator reports connection and
location failures as unavailable.

With identical settings, the scheduled command first produced a journal
backup. It then refused active, reversed and trial topics while preserving
that set and eight rotation candidates. Keep this release out of service
until serving and matched backup support land.

I reran the installed checks (46), disposable topics (27), mixed reads (37),
matched recovery (1), journal (103), archive (34), topic memory (21) and
pure tests (443) serially on the isolated fixture. All 712 checks passed.
TypeScript, whitespace and Atelier checks passed. The production build
and combined owner exercise belong to the final item.

### Responses

- 1-3cp9.1: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
- 1-3cp9.2: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
- 1-3cp9.3: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
- 1-3cp9.4: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
- 1-3cp9.5: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
- 1-3cp9.6: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
- 1-3cp9.7: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
- 1-3cp9.8: fixed in f23ac0e398bf9c3b6f4435885b4f78540e6e6ab6
