---
schema: atelier.item
schema_version: 3
id: lor-0j7o
title: Give the owner an automatic weekly review and optional energy and mood history
status: building
mission: lor-c0o2
labels: []
priority: medium
blocked_by:
- lor-4gam
implementers:
- thread:delegated-task:command%3Amcp%3A65ec73bf-0696-4577-ade9-24c68a74a3cf%3Adelegate-task%3A318f3d50-49d9-4d11-b396-0ef5089f7dc7
ready: null
trivial: null
caused_by: null
created_at: 2026-12-12T18:47:38.866381656Z
---

## Goal

Open a weekly review without filling in a form. See where counted time went, how habits changed, what advanced, and what to try next.

## Done when

- [ ] Compare consecutive local weeks, explain missing data, and distinguish agent outcomes from owner activity. Show project movement, habits, neglected intentions and up to three next steps selected from stored project next actions and open tasks by rules over progress and due dates. Show why each was picked and omit empty suggestions. No model call on page load.
- [ ] Voluntary mood and energy entries can be viewed and corrected alongside activity. Show descriptive patterns only with enough observations, never a score or prompt. Verify sparse and empty weeks, local boundaries and mobile layout.

## Scope

Automatic read-time dashboard review with a phone entry point, weekly notes, optional mood and energy logging, navigation and tests. No new scheduled messages.
