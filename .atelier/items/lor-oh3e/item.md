---
schema: atelier.item
schema_version: 3
id: lor-oh3e
title: Pressing Send again after a lost reply can't send the message twice
status: changes_requested
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- e41cd39b-cea4-4d4c-9a68-bc670feb56ef
ready: null
trivial: null
caused_by: null
created_at: 2026-12-22T19:14:50.207Z
---

## Goal

The owner never has to work out whether a message to the assistant arrived. After a lost
reply, Send again finishes the same message. This replaces the "Check submission" and "Start
a new submission" steps on the web and in the phone app.

## Ready for review

- [x] From Today, Search, the web inbox and the Android inbox, Send after a lost reply repeats the same message, and it reaches the thread and the inbox once.
- [x] The retry works after a crash, with another thread configured, with the quote gone, and past midnight.
- [x] Edited words, another quote, or the same words sent on purpose are a new message.
- [x] A refusal means nothing was sent, says why, and keeps the words.
- [x] No uncertainty, checking or start-over controls remain on either client.

## Scope

In: the submission contract, its server, web and Android clients, tests and docs. Out: the
phones' older `{"action":"send"}` call, which keeps working without an id; WhatsApp, which
already worked this way; installing the app on the owner's phone.

## Report

T3 accepts a `commandId` once, so `submitAssistant` (`src/server/channel/submission.ts`) saves
the exact command, sends it through the native connection WhatsApp already has, records the
message and deletes the saved command. The hold, receipt and digest evidence, the check
action, the clients' warning states and the compiled delivery trial are gone.

- These sends used `t3 thread send`, which has no command id. They now need the
  `LOR_CHANNEL_T3_NATIVE_*` settings, and are refused without them or while T3 is down.
- `t3 thread send` answers a question the thread is holding open. A native message queues
  behind it instead, as WhatsApp messages do. The agent page already sends questions through
  the inbox, not the question tool.
- Changing the draft after an unconfirmed send makes a new message, and the first may still
  have arrived. That is what an edit means, so there is no warning.
- If T3 itself rejects a command, repeating it is rejected again. Editing the words gets past it.
- The clients no longer reject replies with repeated JSON fields or an unexpected status: the
  server is ours, and a wrong guess is now harmless.
- Both unused `askAgentFn` server functions are removed.

Verified: typecheck, `pnpm test` (504), `pnpm test:db:fast` (360), the assistant, today and search UI flows and the Android build with its
1,122 tests on the Mac. A production build in Chrome against a fictional T3 that takes a message
and drops the reply: Today, Search and the inbox each sent twice and delivered once. The packaged
T3 `0.1.17-nightly.20261217.6373` on a throwaway home gave the same command the same sequence
twice and stored one message. The Android screen was not looked at on a device.

### Responses

- 1-78d9.1: fixed in 9eb2cc5a8fa718986b2882c623711e49eea35a4d
- 1-78d9.2: fixed in 8c60399169cf44d5419db9a83f2a851620c26fd0
