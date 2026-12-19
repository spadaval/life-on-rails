---
schema: atelier.item
schema_version: 3
id: lor-wny6
title: Reconcile an accepted WhatsApp message after a crash before handing it to T3 again
status: building
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A24967f8b-a725-411b-8e4e-925bb3ad0339
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T17:32:33.196Z
---

## Goal

A repeated inbound WhatsApp message must not trigger two assistant turns
when the receiving transport can identify the first acceptance. At
cc6b5108 the long-poll bridge chose at-least-once delivery. A simulated
receiver accepted one message and exited the process inside `pollOnce`.
On restart there were two acceptances and one observation. A third poll
delivered nothing. A second turn can repeat an action or answer a newly
pending question, so it is unsafe to assume that replay is harmless.

## Ready for review

- [ ] Confirm the real T3 transport supports a stable caller-supplied key or a durable way to reconcile acceptance. Exercise a busy thread and a pending question. If the transport lacks that contract, name the prerequisite and keep delivery semantics unchanged until it exists.
- [ ] Using that verified contract, interrupt after acceptance before recording the receipt. Resuming from the same WhatsApp ID yields one queued turn, one observation and an advanced cursor.
- [ ] A refusal before acceptance permits delivery. Identical text with distinct IDs is delivered twice. Concurrent attempts with one ID cannot enqueue two turns.
- [ ] Preserve existing history. Update the channel section of the product spec and the receive comment with the actual guarantees and recovery behavior.

## Scope

The inbound WhatsApp bridge (`pollOnce`, `receive` and the T3 transport)
in `src/server/channel/channel.ts`. Use synthetic messages and no external
sends. Today's `t3 thread send` exposes no request key. A local marker
or a fake with stronger guarantees cannot establish acceptance. The app
inbox and dashboard lack an external event ID and need their own caller
contract. Mail retries after partial effects belong to lor-doyc.
