---
schema: atelier.item
schema_version: 3
id: lor-094g
title: Keep next tasks readable beside the inspector and distinguish logged habits from sensed activity
status: building
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:fbca284339a1005f0642470d3fbd192928de9c6e0c116b87836ac08d7f957e62
ready: null
trivial: null
caused_by: null
created_at: 2026-12-18T03:37:08.462Z
---

## Goal

Choose and open a next task even with the inspector open. See which targets are met and how many habits were logged without mistaking phone evidence for progress.

## Ready for review

- [ ] At 1280 by 800, project titles, next actions and One-offs / Admin facts stay readable with and without the inspector. Titles look actionable and work by keyboard and on phone widths.
- [ ] Goals and Today identify rolling seven-day totals and show met hour targets at full width. Review identifies its Monday to Sunday calendar week.
- [ ] Today and Goals lead with daily or rolling habit log counts. Phone evidence is separate, clearly sensed, and never counts. Missing evidence cannot contradict real logs.
- [ ] Regression checks pass and verify-lor captures the changed flows on synthetic data.

## Scope

The Goals list, Today habit and goal rows, Review period labels, their data helpers and regression checks. Preserve the phone app, time accounting, calendar comparisons and existing navigation.
