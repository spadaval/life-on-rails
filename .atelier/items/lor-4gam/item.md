---
schema: atelier.item
schema_version: 3
id: lor-4gam
title: Show four weeks of goal progress and habit history with editable evidence and logs
status: building
mission: lor-c0o2
labels: []
priority: medium
blocked_by:
- lor-1jxb
implementers:
- thread:delegated-task:command%3Amcp%3Af5a577a0-50b3-4949-9ba2-8588c0322612%3Adelegate-task%3A89ddfd18-018b-49fb-b069-77b2b7bd112b
ready: null
trivial: null
caused_by: null
created_at: 2026-12-12T18:47:38.572031555Z
---

## Goal

Show what moved each goal and how often habits happened, including recent corrections.

## Done when

- [ ] Goal detail shows four comparable weeks, last progress, recent completed work, contributing projects and sessions with links to Time, and a next action. Overlapping descendants count once.
- [ ] Habits show dated logs, daily or weekly frequency and flexible targets, editable evidence sources including none, and corrections for missed or erroneous logs including yesterday. Sensor evidence alone never writes a completion, fills a logged day, increases a logged count or advances a target on any surface. Test an evidence-only day. Verify timezone boundaries and app rendering.

## Scope

Dashboard Goals, shared history queries and device data, app Goals, sensor configuration, habit log edits. Preserve the current rolling seven local days for headline hours.
