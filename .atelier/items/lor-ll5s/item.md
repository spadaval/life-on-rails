---
schema: atelier.item
schema_version: 3
id: lor-ll5s
title: Give all assistant launches the same opt-in workspace and rehearse recovery offline
status: building
mission: lor-9z1n
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A20d389d9-ff16-4ee1-aa25-4ff3ece072ed
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T17:30:19.152Z
---

## Goal

Make one opt-in launch directory apply to every assistant job. Keep replies
on the configured inbox thread and make each new launch select its role
without relying on ambient instructions in the destination.

## Ready for review

- [ ] Drive the four scripts and server launcher with a default, a directory with spaces set only in the env file, process precedence and restoration (absent and empty). Follow the path rules in decisions.md. Check child environments for unrelated credentials. Validate the server path on launch without breaking startup.
- [ ] Check an invalid destination before reserving work or the no-mail exit. No worker starts on empty or refused reservation. Separately test a failed versioned begin in the database. A worker prompt starts with that claim and stops on refusal.
- [ ] Verify an explicit agent-page prompt on every new launch, including the server helper. The launchers write no role files and work in a destination without any.
- [ ] Run real t3Handoff against a recording LOR_T3_BIN with a busy inbox across switch, restart and rollback. Keep a single send per app reply on LOR_CHANNEL_THREAD and create no thread for it. In the same rehearsal start a job in the configured directory.
- [ ] With outbound delivery disabled, present a recorded external message ID, completed work ticket and acknowledged mail batch again after restart. Count handoffs and acknowledgements. Distinguish fresh app sends and ambiguous crash windows from durable receipts.
- [ ] Update .env.example, the product spec and operating guidance with the timer and server reload boundaries, destination instructions, readers, writers, drain, verification and rollback. Report focused runner, channel and test database checks and the typecheck.

## Scope

Runner scripts and their configuration, the server's existing launcher,
tests and documentation. Keep normal inbox replies, the default workspace,
timer models and mail batch filtering compatible. No deployment, service
reload, real delivery or database migration.
