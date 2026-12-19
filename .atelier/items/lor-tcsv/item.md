---
schema: atelier.item
schema_version: 3
id: lor-tcsv
title: Round-trip versioned pages through a local Git archive without touching operational data
status: in_review
mission: lor-v6f3
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A58b1b294-35b1-42de-86f3-baec2a1fe013
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T17:44:53.636Z
---

## Goal

Make retaining the original page history and recovering later edits
testable before a writer moves. Leave one ordinary Markdown file for
each current page. Keep LoR identifiers, relationships and provenance
recoverable without putting operational records in Git.

## Ready for review

- [x] Exercise the real commands against disposable Git and PostgreSQL. Require explicit local socket settings. Prove missing input, the serving name, a same-source target, ambient app URLs, an env file and unsupported URL options cannot redirect a write. Check the actual connection before writing. No automatic migration, seed, network service or remote write.
- [x] Export all pages and versions in one repeatable read, read-only transaction. Commit a concurrent source edit between the two reads. Prove a coherent snapshot. Include guidance, inbox, daily and weekly pages, generated briefs and unknown groups. Reject unmappable slugs without publishing.
- [x] Restore a trusted, pinned snapshot into empty page tables of a separate test database in one transaction. Compare every stored field, including exact timestamps, sparse numbers, subjects, titles, digest flags, labelled wiki links and body bytes. Prove that seeds, absent subjects and damaged input fail without partial writes. Leave operational data unchanged.
- [x] Rehearse applying one pinned later Git revision of the same archive. Keep the snapshot head as a separate version even for a recent UI edit. Verify the new version's provenance. Reject a changed target, altered metadata, additions, deletions, renames and nonregular files. Leave drafts alone.
- [x] Exercise a dirty index, competing publication and interrupted export. Prove no writes to the source checkout, unrelated files or existing unowned output. Keep page text and private locators out of diagnostics.
- [x] Document the API and CLI, editor and history, search, digest, assistant, entity links, weekly review, Today, phone capture and wall consumers. Give setup, rollback and final reconciliation steps. Report fixture counts, checks, typecheck and anything still unverified.

## Scope

Local page transfer tooling, integration tests and operating guidance.
Keep the operator in control of the destination. No new service, live
cutover, database schema migration, automatic push or removal of originals.

## Report

Page history can now round-trip through a private local Git archive before
any writer moves. `pnpm pages:archive` exports, compares, restores the pinned
root snapshot and applies one pinned descendant's body edits. The tool is
`scripts/page-archive.ts`; the operating guide and consumer inventory are
`docs/page-archive.md`. The mission's `decisions.md` records the implemented
contract. No live writer, schema or client routing changed.

The archive holds one ordinary current Markdown body per slug and one
manifest for history and metadata. SQL text parameters preserve PostgreSQL
microseconds; native timestamp parameters were found to truncate them
through JavaScript Date. Recovery validates the entire result before
commit. Git imports append an explicit `git-import` version and keep the
snapshot head even inside the UI amend window.

Validation, using only the two dedicated synthetic databases in the supplied
isolated PostgreSQL 18 cluster:

- `pnpm test:page-archive`: 24 tests passed. The harness explicitly migrates
  and truncates only its supplied test databases; the transfer commands
  never migrate or seed. Each fixture has 12 pages and 24 retained versions
  (1 and 4), all seven groups, two subject references, digest flags, distinct
  historical/current titles, independently different page/head timestamps,
  null/empty provenance, labelled wiki links, Unicode, CRLF and unterminated
  bodies. Operational fixtures include an entity, project, queued task/work,
  observation, mail cursor and wake queue. Every public operational table
  is compared before/after recovery.
- The deterministic export API test commits a source edit between the two
  SELECTs, confirms repeatable-read and read-only settings, attempts a write
  and proves a coherent old snapshot. CLI tests cover all four commands,
  exact recovery, a later body edit, missing subjects, seed conflicts,
  changed targets, damaged root snapshots, metadata/structure changes,
  nonregular files, empty Git trees and non-descendant revisions.
- CLI isolation tests reject missing inputs, the serving name, a same-source
  target, unsupported/duplicate URL options and an actual socket-file alias
  whose directory does not match the server. Ambient app/PG variables and
  an env file cannot redirect a write. Dirty caller/editor indexes and
  drafts, competing publication and SIGKILL before publication are covered.
  Diagnostic assertions exclude page text and private locators.
- `pnpm test`: 41 files and 365 tests passed. The existing suite emits a Git
  not-a-repository diagnostic while exercising a disposable verification
  copy; its checks passed.
- `pnpm typecheck`, `pnpm pages:archive --help`, `atelier check`, documentation
  link checks and `git diff --check` passed.

Limits: this is a local recovery rehearsal, not an ongoing synchronizer or
a live cutover. The explicit `_test` name and connection identity guards
cannot prove an operator has kept valuable data out of the chosen target.
Only committed existing-body edits are supported. No production build,
browser/device/wall parity, live backup restore or real data was exercised.
The guide lists setup, rollback and the final writer-drain/reconciliation
work needed for a separately authorized switch. Independent item review
remains next; no project branch was pushed or merged.
