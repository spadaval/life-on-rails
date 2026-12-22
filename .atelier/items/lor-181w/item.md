---
schema: atelier.item
schema_version: 3
id: lor-181w
title: Check an uncertain send from Today, Search and the Assistant inbox
status: in_review
mission: lor-6dc7
labels: []
priority: medium
blocked_by:
- lor-3k3v
implementers:
- thread:delegated-task:command%3Amcp%3Ad0e25243-590f-4c13-b6a7-5e77e52e6125%3Adelegate-task%3Ac3485af8-e272-4814-beb4-3b51b4f46f36
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-22T14:06:42.703Z
---

## Goal

When an assistant submission is uncertain, check it from the open
draft in Today, Search and Assistant. A fresh draft can use the same
words. Preserve a newer edit and its quote when the earlier response
arrives. Keep web drafts in memory.

## Ready for review

- [x] Follow [the composer and confirmation rules](../../missions/lor-6dc7/decisions.md#decisions)
  at all three entry points. Include delayed and out-of-order results,
  same-text replacement, changed context or quote and old servers.
- [x] Repeat the compiled lost-response trial using the verify skill.
  Count calls and observations as well as clicks, confirmations,
  visible drafts and intentional repeats. Exercise an unresolved
  handoff and a known refusal. Keep existing Today Undo, Search
  shortcuts and Assistant work actions intact.
- [x] A page action, dismiss or Undo cannot turn Check back into
  Send. Allow an explicit new submission after uncertainty even
  for a fixed Search query. Starting over sends nothing and warns
  of the duplicate risk. Test this separately from a fresh Send.
- [x] Across automatic date rollover, Check uses the submitted date
  and ID. A new send uses the newly displayed date. Drop the reply
  that evicts its own quote from the 50-message window. Confirm
  through Check without cancelling the quote or sending again.
- [x] Keep a pending draft and its check available in the same tab
  when service loss includes the failed send and revalidation,
  including Today's minute refresh. Recover without a document reload,
  retyping or another send. A read failure can never trigger a write.

## Scope

Use the server contract from [lor-3k3v](../lor-3k3v/item.md). Keep the
legacy server entry points for earlier clients. No Android changes or
additional storage.

## Report

A lost response leaves **Check submission** on Today, Search and Assistant.
It checks the frozen request without sending again. Changing words or
a quote can only create a new draft. When the abandoned submission is
still pending or uncertain, the draft warns about possible duplication.
Only the matching acceptance confirms the message. See the
[contract](../../../docs/assistant-submissions.md).

At `fac251f2`, TypeScript checking, 574 pure tests and 125 affected
PostgreSQL tests passed. The compiled production archive had SHA-256
`d3dc0300b2793c9380743d6fd2ffe087138294942f972f0187873f816eabb04a`.
Six isolated Chrome runs used a fictional recording command, 22 migrations
and fresh databases. The screen and order checks passed for Today (117),
Search (12), Assistant (22) and Assistant refresh ordering (25). The console
recorded the intended 409 and simulated 503 responses. There were no
missing assets.

- On each surface a click reached the receiver and committed before a
  forced stop and dropped response. Reads failed in the same tab. Each
  recovery confirmed that ID with one Check and zero new calls. A deliberate
  repeat of the same words brought the total to six receiver calls, six
  observations and six receipts across three surfaces. After each
  acceptance only the fixed Search query offered a separate repeat action.
  Today and Assistant released both the words and the submission ID. Today checked the
  previous day's context and used the new date on the repeat. Assistant
  checked after its quote fell out of the 50-message window.
- A second run verified dismiss, Today opened through a time block at
  midnight and Search finding its accepted question after refresh. The
  browser waited for the next result on Back. Tests of the route cache
  cover the case where the visible entry differs from the latest load.
- With the assistant turned off, all three surfaces refused before handoff.
  A database interruption after handoff left one hold per surface. Checks stayed
  uncertain, including across Today Delete and Undo. Starting over sent
  nothing. The three explicit retries after refusal, three interrupted
  handoffs and three separate sends made nine calls and six observations.
- Delayed responses did not clear retyped words, another quote or a
  different Search query. Both ways of removing a missing quote warned
  without sending. Duplicate result keys and an impossible quote refusal
  left Check available and recovered with zero extra calls.
- Earlier clients at `b6d759c6` made three accepted legacy sends. In
  the other direction, new Send and Check both failed on the earlier server
  (HTTP 500 on Today and 400 on Assistant and Search). None reached the
  receiver. All three drafts stayed unconfirmed.

The checks used fictional messages at 390 and 1280 pixels. A hard reload or
leaving the composer can discard the submission ID. Legacy sends do not gain
a retry key. The [integration item](../lor-08go/item.md) owns the reusable
fixture and the comparison across restored copies.
