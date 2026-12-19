---
schema: atelier.item
schema_version: 3
id: lor-wny6
title: Reconcile an accepted WhatsApp message after a crash before handing it to T3 again
status: open
mission: null
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T17:32:33.196Z
---

## Goal

One inbound message reaches the assistant once, even when LoR restarts
after T3 accepted it and before the channel wrote its observation. At
cc6b5108, a fake destination appended an acceptance and exited the process
inside `pollOnce`. Presenting the same message on restart produced two
acceptances and one observation. A third poll after that write delivered
nothing. The mail runner's separate partial-effects problem is lor-doyc.

## Ready for review

- [ ] A test interrupts after durable acceptance but before the local receipt. A restart with the same message produces one queued turn, one observation and an advanced cursor.
- [ ] Failure before acceptance still allows delivery. Two distinct messages with identical text both arrive. Concurrent arrivals with the same source ID cannot enqueue two turns.
- [ ] Verify what the receiving transport guarantees, including a busy thread and a pending question. Preserve existing inbox history and do not replay ambiguous effects.

## Scope

Inbound channel delivery in `src/server/channel/channel.ts` and the T3
handoff contract. Test with synthetic messages, no live sends. A local
marker alone cannot distinguish a failed send from an accepted send whose
acknowledgement was lost.
