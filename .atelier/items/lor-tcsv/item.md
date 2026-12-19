---
schema: atelier.item
schema_version: 3
id: lor-tcsv
title: Round-trip versioned pages through a local Git archive without touching operational data
status: open
mission: lor-v6f3
labels: []
priority: medium
blocked_by: []
implementers: []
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

- [ ] Exercise the documented export, compare and recovery commands against disposable PostgreSQL and Git. Use an explicit read-only source and a separate recovery database with a positive isolation guard. No implicit live connection or remote writes.
- [ ] Compare every stored page and version field, including exact timestamps, sparse history, references, labels, wiki links and body bytes. Account for guidance, inbox, generated summaries, daily and weekly pages and unknown groups. Keep operational records unchanged.
- [ ] Read committed input at a single revision. Prove an edit made in Git after export can be returned as a later version, retaining prior history. Reject competing changes, bad paths, corrupt or mismatched metadata and absent subjects without partial edits or silently discarding a draft.
- [ ] Exercise a dirty index, concurrent change and interrupted export. No writes to the source checkout, unrelated files, operational tables or existing unowned output. Exclude raw notes and private locators from diagnostics.
- [ ] Document the inventory, command examples, failure recovery, final reconciliation and outstanding client work. Report the exact fixture counts, test commands and typecheck.

## Scope

Local page transfer tooling, integration tests and operating guidance.
Keep the operator in control of the destination. No new service, live
cutover, database schema migration, automatic push or removal of originals.
