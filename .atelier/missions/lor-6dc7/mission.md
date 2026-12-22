---
schema: atelier.mission
schema_version: 3
id: lor-6dc7
title: Retry a question or reply without sending the assistant a second message
status: done
labels: []
lead: mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
planners:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
created_at: 2026-12-22T14:02:13.816Z
---

## Why

The owner asked on 19 December 2026 to preserve the assistant inbox
and avoid duplicate replies. In a [lost-response trial](decisions.md#what-happened)
on 22 December, the assistant received one question twice even
though the first submission succeeded. A missing observation can
hide the second delivery from someone checking the inbox.

## Outcome

When the reply to Send goes missing, the person can check the same
submission from Today, Search or the Assistant inbox on the web or
phone. That check can confirm one accepted message without sending
a second one. If LoR cannot establish acceptance it says so and keeps
the draft. An intentional second message can use the same words.

## Success criteria

- On isolated PostgreSQL, race matching and conflicting requests and
  interrupt the service before and after the receiver accepts. Count
  actual receiver calls separately from committed observations. One
  operation may reach the receiver at most once while evidence is
  retained. Confirm only a matching durable receipt.
- Use the compiled app with a local substitute for the assistant.
  Repeat the lost response in Today, Search and Assistant, including
  a quoted reply. Recover in the same tab after an outage that also
  interrupted the next page refresh. Check the
  original submission through day rollover or a missing quote.
  Demonstrate two deliberate identical sends and preserve a newer
  edit during a delayed response. Repeat the corresponding phone
  behavior in Android tests and on a disposable emulator. Count
  taps, handoffs and observations. No pasted IDs.
- Restore a matched backup with the source unavailable. Check one
  accepted submission and an unresolved one. Prove a check against
  an older snapshot cannot send. Preserve the journal, topics, phone
  Note receipts and versioned work decisions.
- Show that old clients still work, new submissions refuse an
  incompatible server before delivery, and a malformed or unrelated
  reply cannot clear a draft. Document the [limits](decisions.md#say-what-is-known)
  on process death, legacy clients and lost history.

## Scope

Start with [the server and a real SQL trial](../../items/lor-3k3v/item.md).
Then [the web composers](../../items/lor-181w/item.md) and
[the Android inbox](../../items/lor-c62r/item.md) can proceed separately.
Finish with [the installed interruption and restore trial](../../items/lor-08go/item.md).

Keep the current assistant conversation, command and interaction with
waiting questions. Exclude WhatsApp, outbound assistant notifications,
T3 tools, voice, Quick Capture, work decisions and other writers. No
on-disk composer queue or new service. This mission covers the current
draft and the original SQL evidence. It does not prove delivery to a
real assistant, execution of a task, or recovery of a lost client.

## Authority

The implementers may change this repository, use fictional fixtures,
build the public source on the build host and exercise isolated test
servers and emulators. Use actual database transactions and client
actions. Count the receiver independently. No private inputs, accounts,
live messages, live service changes, new credentials, new permissions,
spending or deletion of user data. Changes of product direction and
irreversible operations remain with the owner.

## Result

Today, Search and the web and Android Assistant inboxes now let someone
check a lost reply without sending again. In the [compiled trial](../../items/lor-08go/item.md#report),
each web composer recovered an accepted message after a failed refresh.
Three Sends and three Checks made three calls. Three deliberate repeats
made three more. Today checked the original date across midnight. The
inbox kept its original quote after the message left the visible list.

On the [Android emulator](../../items/lor-c62r/item.md#report), four Sends
and two Checks made four calls, three observations and one unresolved
attempt. A late response left the retyped draft and warning in place.
Neither client needed a pasted ID. Malformed confirmations kept Check
available. New clients made zero calls on the older server. Older clients
still send without the new protection.

In [the database tests](../../items/lor-3k3v/item.md#report), racing
requests and interrupted processes could not take over an existing
attempt. The receiver counted calls independently of the inbox. After
restart, a matching observation and receipt confirmed acceptance.
An unresolved attempt stayed uncertain.

Both source-unavailable restores preserved the journal, topics, phone
Note receipt and stale work refusal. The earlier backup confirmed neither
attempt. The later one confirmed the first. Checking both attempts on
both copies made zero new calls and changed none of the 38 tables.

Keep the [recovery limits](../../../docs/assistant-delivery-trial.md#recovery-and-rollback)
in mind. Losing the draft ID or the original SQL evidence can make a
new submission a duplicate. The receiver was fictional. The trial
changed no live service or personal device.

## Plan responses

- 1-4nu5.1: fixed in 13da51affa06b4d2037b9e2be06adc09fa64be17
- 1-4nu5.2: fixed in 13da51affa06b4d2037b9e2be06adc09fa64be17
- 1-4nu5.3: fixed in 13da51affa06b4d2037b9e2be06adc09fa64be17
- 1-4nu5.4: fixed in 13da51affa06b4d2037b9e2be06adc09fa64be17
- 1-qeh8.1: fixed in 13da51affa06b4d2037b9e2be06adc09fa64be17
- 1-qeh8.2: fixed in 13da51affa06b4d2037b9e2be06adc09fa64be17

## Authorization

- Go-ahead from human for the plan at dcc1a68282dbf05b882ec8fe6baff4ae39a77b2f, relayed by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2, 2026-12-22T14:21:10.770Z: just implement the thing.
