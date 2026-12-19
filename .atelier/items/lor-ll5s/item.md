---
schema: atelier.item
schema_version: 3
id: lor-ll5s
title: Give all assistant launches the same opt-in workspace and rehearse recovery offline
status: open
mission: lor-9z1n
labels: []
priority: medium
blocked_by: []
implementers: []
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

- [ ] Tests drive the four scripts and the server's new-thread helper with the default, a directory with spaces set only in the operator env file and a restored default after removing that key. A process override wins over the file. An invalid destination fails without launching elsewhere, consuming a ticket or acknowledging mail. Unrelated secrets stay out of child environments.
- [ ] The agent page remains authoritative. A queued worker still begins with its versioned reservation check. No work starts if refused. Check the recorded prompts, including a destination with no role files. The launchers leave the destination untouched. Document that an existing project can still supply its own instructions.
- [ ] In one no-delivery rehearsal with the new directory set, a busy inbox still receives exactly one send to LOR_CHANNEL_THREAD, with no new thread for that message, while a new job starts in the configured workspace. Also cover mock mail, refusal, restart and rollback. Count accepted launches and acknowledgements, including a completed request presented again. Distinguish transport acceptance from effects and report unproven crash windows.
- [ ] Update the product spec and operating guidance with configuration, relevant readers and writers, drain, verification and rollback. Record focused runner, channel and database test results and the typecheck in the Report.

## Scope

Runner scripts and their configuration, the server's existing launcher,
tests and documentation. Keep normal inbox replies, the default workspace,
timer models and mail batch filtering compatible. No deployment, service
reload, real delivery or database migration.
