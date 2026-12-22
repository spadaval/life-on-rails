---
schema: atelier.item
schema_version: 3
id: lor-181w
title: Check an uncertain send from Today, Search and the Assistant inbox
status: open
mission: lor-6dc7
labels: []
priority: medium
blocked_by:
- lor-3k3v
implementers: []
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

## Scope

Use the server contract from [lor-3k3v](../lor-3k3v/item.md). Keep the
legacy server entry points for earlier clients. No Android changes or
additional storage.
