---
schema: atelier.item
schema_version: 3
id: lor-yfm0
title: Today's Ask box keeps its Sent notice until the next message is typed
status: in_review
mission: null
labels:
- dashboard
- bug
priority: medium
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready:
  by: lead of lor-2803, from the design audit
  at: 2026-11-17T14:42:51.161795015Z
trivial: null
caused_by: null
created_at: 2026-11-17T14:42:10.655995729Z
---

## Goal

After a question is sent from Today's Ask box, the 'Sent' notice stays until the next thing happens. Today the box's own code clears the notice straight after `act` sets it, so a sent question gives no sign it went.

## Done when

- [x] Sending a question from Today leaves the notice visible until the next action or the next keystroke in the box, shown by the verify skill on the test server.
- [x] A failed send shows its error in the same place.

## Scope

`src/routes/index.tsx`: `act` (lines 55-63) and `AskAgent` (from line 397) on 2026-11-17.

## Context

- Found by GPT-6.1 Sol's fact-check of the design audit on 2026-11-17 (mission lor-2803); read again in the code the same day.

## Report

Today now shows the outcome beside Ask. The shared action runner used to
erase the success notice in the same turn. It now owns both outcomes, so
a refresh keeps the confirmation until the next page action, navigation,
dismissal or edit. A failure keeps the draft. If a new draft has the same
words as the one in flight, a late success leaves it alone. Reset visibility
had the same problem and now hands its result to the same runner.

- [Today's browser check](../../../scripts/ui-check.mjs) failed on the old
  bundle waiting for Sent after the first question. With the build from
  `2c4ecb82d26b`, `verify.mjs screen today` passed all
  113 checks, including the refused question, explicit retry, confirmation
  after refresh, and typing while an unrelated Undo is available. This
  flow supplies fictional responses in the browser.
- An isolated test server on port 3857 used the real dashboard handler
  with a local stand-in for the assistant. At 1280 and 390 pixels wide,
  both outcomes stayed in view. Ten deliberate submissions produced
  eight observations and two refusals. Repeating Enter during a delayed
  send made no extra request and kept the retyped draft. Both resets
  showed their result. No external message was sent.
- TypeScript and the 483 standalone tests passed. This fixes feedback on
  Today. It does not establish delivery if a request loses its response.
