---
schema: atelier.item
schema_version: 3
id: lor-fayw
title: Keep task titles readable when a Goals detail panel is open at 1500px
status: open
mission: null
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-12T20:41:29.099557305Z
---

## Goal

Task titles stay readable while a goal, project or habit is open beside Goals. With the demo data at 1500px, the One-offs / Admin and With the agent panels stay in two columns inside the reduced list width. Their fixed controls and parent metadata leave some titles only a letter wide. This predates lor-4gam and was reported and visually confirmed during its review.

Evidence: `/tmp/lor-verify/life-on-rails-lor-4gam/4gam/goal/goals.png`. Reproduce with the demo set and `/goals?id=Ship%20the%20Field%20Guide%20app` at 1500px.

## Done when

- [ ] With a detail panel open at 1500px and 1280px, the demo's long task titles in One-offs / Admin and With the agent remain readable. Metadata and controls wrap or the panels stack before a title collapses to a letter per line. The task actions remain reachable.
- [ ] Save demo screenshots with the detail panel open and closed at 1500px, plus a narrow-screen check, and run the Goals verification flow.

## Scope

The task-panel grid and task-row sizing in `src/routes/goals.tsx`. Preserve task ordering and actions. No history, attribution or commitment changes.
