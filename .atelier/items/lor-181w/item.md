---
schema: atelier.item
schema_version: 3
id: lor-181w
title: Check an uncertain send from Today, Search and the Assistant inbox
status: building
mission: lor-6dc7
labels: []
priority: medium
blocked_by:
- lor-3k3v
implementers:
- thread:delegated-task:command%3Amcp%3Ad0e25243-590f-4c13-b6a7-5e77e52e6125%3Adelegate-task%3Ac3485af8-e272-4814-beb4-3b51b4f46f36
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

- [ ] Follow [the composer and confirmation rules](../../missions/lor-6dc7/decisions.md#decisions)
  at all three entry points. Include delayed and out-of-order results,
  same-text replacement, changed context or quote and old servers.
- [ ] Repeat the compiled lost-response trial using the verify skill.
  Count calls and observations as well as clicks, confirmations,
  visible drafts and intentional repeats. Exercise an unresolved
  handoff and a known refusal. Keep existing Today Undo, Search
  shortcuts and Assistant work actions intact.
- [ ] A page action, dismiss or Undo cannot turn Check back into
  Send. Allow an explicit new submission after uncertainty even
  for a fixed Search query. Starting over sends nothing and warns
  of the duplicate risk. Test this separately from a fresh Send.
- [ ] Across automatic date rollover, Check uses the submitted date
  and ID. A new send uses the newly displayed date. Drop the reply
  that evicts its own quote from the 50-message window. Confirm
  through Check without cancelling the quote or sending again.
- [ ] Keep a pending draft and its check available in the same tab
  when service loss includes the failed send and revalidation,
  including Today's minute refresh. Recover without a document reload,
  retyping or another send. A read failure can never trigger a write.

## Scope

Use the server contract from [lor-3k3v](../lor-3k3v/item.md). Keep the
legacy server entry points for earlier clients. No Android changes or
additional storage.
