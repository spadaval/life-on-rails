---
schema: atelier.item
schema_version: 3
id: lor-uda1
title: Extend the proven page writer to reversible daily and weekly enrollment
status: building
mission: lor-wogz
labels: []
priority: medium
blocked_by:
- lor-a27b
implementers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A56a5fcfe-8d9f-4538-a042-87cd4e3eba7e
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T20:06:04.908Z
---

## Goal

An operator can enroll existing and future daily and weekly notes in
the same recoverable Git writer, leaving the brief and other pages alone.

## Ready for review

- [ ] Reuse the lor-a27b writer. Add an explicit dated mode, verified
      database, vault and prefix, separate ref, exact inventory and
      read-only preflight. No activation or fallback from app defaults.
      Require a clean target and pinned baseline. Preserve the topic
      rehearsal and the disabled path.
- [ ] Verify valid dates and ISO weeks including year boundaries, both
      first creates and updates. Cover conflicting slugs, bad dates,
      entity, intent and digest refusal. Protect ownership in PostgreSQL
      against older clients and direct competing creates and updates.
- [ ] Exercise sparse history, attribution, CRLF, a missing final newline,
      restart, post-publication failure, no-op and an intervening edit
      before retry. Cover loss of configuration and unexpected ref heads.
      Never acknowledge a partial projection as complete.
- [ ] Rebuild only the enrolled group, compare exact rows, preserve all
      controls including morning briefs, reverse after a later write and
      prove the previous writer alone can edit. Run isolated writer and
      page checks, typecheck and repository checks.
- [ ] Specify the required Git, file and SQL steps from decisions.md.
      Exercise Git session persistence, receipts for identified creates,
      legacy duplicate slugs and a failed file step. Prove guard install,
      restore, inactive marker and refusal by a stale process after reverse.

## Scope

Core ownership and operator controls, with no serving activation.
Document interfaces for lor-dwp5 and lor-sknk. Keep user settings and
ordinary routes unchanged until integration.
