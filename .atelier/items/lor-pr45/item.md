---
schema: atelier.item
schema_version: 3
id: lor-pr45
title: Check the latest draft reaches both Notes retries when a page guard is damaged
status: open
mission: null
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T08:18:27.288Z
---

## Goal

A pending draft can say “Not saved yet” before a refusal arrives.
The [first review](../lor-vvtl/reviews/1-c2gp.md) showed how that text
could satisfy the retry check. Verify what the editor actually sends and
what the server returns on a manual retry and on navigation.

## Ready for review

- [ ] All four missing-table cases show the earlier draft on the first request and the latest draft on both later requests. Each save returns the specific damaged-guard refusal without private SQL details.
- [ ] The test waits for each new response and the actionable error. A pending status or an earlier refusal cannot satisfy either retry. The same editor stays on the page and the original SQL snapshot stays intact.
- [ ] Run the four isolated browser cases and typecheck. Show that an old body or different reply on a retry makes the check fail.

## Scope

Keep this in the page-guard browser exercise and its test support. Use the
existing fictional data and loopback server. Keep the product, guards,
jobs and writer semantics unchanged.
