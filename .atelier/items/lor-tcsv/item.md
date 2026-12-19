---
schema: atelier.item
schema_version: 3
id: lor-tcsv
title: Round-trip versioned pages through a local Git archive without touching operational data
status: building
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

- [ ] Exercise the real commands against disposable Git and PostgreSQL. Require explicit local socket settings. Prove missing input, the serving name, a same-source target, ambient app URLs, an env file and unsupported URL options cannot redirect a write. Check the actual connection before writing. No automatic migration, seed, network service or remote write.
- [ ] Export all pages and versions in one repeatable read, read-only transaction. Commit a concurrent source edit between the two reads. Prove a coherent snapshot. Include guidance, inbox, daily and weekly pages, generated briefs and unknown groups. Reject unmappable slugs without publishing.
- [ ] Restore a trusted, pinned snapshot into empty page tables of a separate test database in one transaction. Compare every stored field, including exact timestamps, sparse numbers, subjects, titles, digest flags, labelled wiki links and body bytes. Prove that seeds, absent subjects and damaged input fail without partial writes. Leave operational data unchanged.
- [ ] Rehearse applying one pinned later Git revision of the same archive. Keep the snapshot head as a separate version even for a recent UI edit. Verify the new version's provenance. Reject a changed target, altered metadata, additions, deletions, renames and nonregular files. Leave drafts alone.
- [ ] Exercise a dirty index, competing publication and interrupted export. Prove no writes to the source checkout, unrelated files or existing unowned output. Keep page text and private locators out of diagnostics.
- [ ] Document the API and CLI, editor and history, search, digest, assistant, entity links, weekly review, Today, phone capture and wall consumers. Give setup, rollback and final reconciliation steps. Report fixture counts, checks, typecheck and anything still unverified.

## Scope

Local page transfer tooling, integration tests and operating guidance.
Keep the operator in control of the destination. No new service, live
cutover, database schema migration, automatic push or removal of originals.
