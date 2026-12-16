---
schema: atelier.item
schema_version: 3
id: lor-112k
title: Give the assistant an in-app work queue and inbox so unfinished T3 requests get followed through
status: building
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- dd41cf15-b0b5-4c6b-ac41-7fd34b82b182
ready: null
trivial: null
caused_by: null
created_at: 2026-12-16T06:26:30.479Z
---

## Goal

Deliver LoR's work queue and two-way in-app assistant inbox across web, Android, unattended runs and memory. Keep WhatsApp as an explicit fallback. Triage unfinished T3 work daily without turning suggestions into commitments.

## Ready for review

- [ ] Deduplicated, prioritized work records retain origin, rationale, decisions and result. Proposals and needs-you cannot run without an owner decision. Approved and bounded automatic work can dispatch without duplication.
- [ ] Dashboard and Android show the queue, actions, source and assistant messages. Owners can send replies. Normal briefs and flags stay in LoR. WhatsApp remains available explicitly.
- [ ] Nightly instructions cover all unsettled top-level threads, respect active work and capture outstanding questions before settling completed conversations. Worker context, memory, CLI and deployment docs match.
- [ ] Verify lifecycle and delivery on the test database, web and Android, including legacy tasks and failure paths.

## Scope

Keep T3 as execution engine, preserve existing tasks, memory and channel history. No bulk triage during development or sends to the owner.
