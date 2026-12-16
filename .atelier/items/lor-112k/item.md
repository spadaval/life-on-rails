---
schema: atelier.item
schema_version: 3
id: lor-112k
title: Give the assistant an in-app work queue and inbox so unfinished T3 requests get followed through
status: changes_requested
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

- [x] Deduplicated, prioritized work records retain origin, rationale, decisions and result. Proposals and needs-you cannot run without an owner decision. Approved and bounded automatic work can dispatch without duplication.
- [x] Dashboard and Android show the queue, actions, source and assistant messages. Owners can send replies. Normal briefs and flags stay in LoR. WhatsApp remains available explicitly.
- [x] Nightly instructions cover all unsettled top-level threads, respect active work and capture outstanding questions before settling completed conversations. Worker context, memory, CLI and deployment docs match.
- [x] Verify lifecycle and delivery on the test database, web and Android, including legacy tasks and failure paths.

## Scope

Keep T3 as execution engine, preserve existing tasks, memory and channel history. No bulk triage during development or sends to the owner.

## Report

LoR now holds the decisions, source, worker and outcome for unfinished work. The nightly assistant checks unsettled T3 conversations and preserves uncertain cases for the owner. The runner starts one assignment at a time, with a limit of three automatically selected starts per local day. Suggestions need approval by default. Messages and flags stay in LoR unless the owner requests WhatsApp, replies there or needs the phone-down alert.

- Web typecheck, 351 unit tests and 246 database tests passed, including races, owner decisions, legacy task handoff, recovery and read receipts. The Today, Goals and Assistant browser flows passed against the test server. Assistant phone and desktop evidence is in /tmp/lor112k-check.
- The remote debug build, 350 Android tests and 696 shared tests passed. On the boat phone emulator, My Day showed the expected counts, approving a proposal moved it to ready and Mark read cleared the server count. The device hub failed to return a screenshot twice, so native appearance is unverified.
- No live sends, phone install or bulk thread changes during verification. Deploy the additive migration and server together, update the versioned agent and messaging-rules pages preserving unrelated live instructions, then resume the work timer.

After review, task deletion closes its queue entry and invalidates reservations. Android suppresses alerts only while Assistant is resumed. The browser keeps drafts and reply selections changed during a send. Inbox history always includes unread updates. The live-page merge preserves unrelated timekeeping edits.

The updated Android build and test tasks passed on boat. Typecheck, 351 unit tests, 249 database tests and the Assistant browser flow passed, including both deletion timings and a deliberately delayed send. The real runner with a simulated T3 command completed, asked and recovered an interrupted turn correctly on the test server. Native alert lifecycle was checked in code and by testing the visibility decision, without a new device run.

### Responses

- 1-5u6a.1: fixed in 27b125b71ff4d6719578838a15b1986464cb29f1
- 1-5u6a.2: fixed in 27b125b71ff4d6719578838a15b1986464cb29f1
- 1-5u6a.3: fixed in 27b125b71ff4d6719578838a15b1986464cb29f1
