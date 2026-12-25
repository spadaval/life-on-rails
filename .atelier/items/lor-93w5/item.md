---
schema: atelier.item
schema_version: 3
id: lor-93w5
title: An agent can close a queue proposal whose work is already done
status: open
mission: null
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-25T08:48:08.960Z
---

## Goal

The Assistant queue stops showing work that is already done. "Finish the writing workspace redesign review" has been `proposed` since 16 December although its item, worldcrafter-jhik, is merged. Only Sumeet can end a proposal today (`decideWork` in `src/server/work.ts`), so the nightly and the weekly review can see that an entry is out of date and can do no more than say so.

## Ready for review

- [ ] An agent can end a `proposed` entry as done, with its evidence, through `lor work`. The entry and the evidence show under completed work.
- [ ] The command refuses any other state, a stale version, and an entry Sumeet has already acted on. It cannot promote or dismiss anything.
- [ ] The agent page tells the nightly and the weekly review to use it.
- [ ] An entry whose source is `weekly` no longer shows a dead `t3-thread://v1/weekly` link beside its real one (`threadHref` in `src/components/assistantClient.ts`, from lor-wlan/1-vb0t.5).

## Scope

- `src/server/work.ts`, its route, `cli/lor.mjs`, `src/components/assistantClient.ts`, the agent page, and their tests.
