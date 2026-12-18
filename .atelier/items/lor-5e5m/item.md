---
schema: atelier.item
schema_version: 3
id: lor-5e5m
title: Open tomorrow’s plan from Today and future time links
status: building
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:d725dc0cbadbc1884e4a73a97bd768d812bfbd00402fb06cf7a81032cf636124
ready: null
trivial: null
caused_by: null
created_at: 2026-12-18T03:37:01.929Z
---

## Goal

Let the owner see tomorrow’s commitments, available stretches and personal deadlines from Today, Time or a dated link. Keep past days available for review.

## Ready for review

- [ ] Future steps and dated links open Calendar with the right navigation highlight. Past review, current Time and a direct Calendar date picker work.
- [ ] Calendar shows personal tasks due that day alongside events and available stretches, handles incomplete data honestly and offers actual time only through today.
- [ ] Automated tests and test-server captures cover day boundaries, DST, missing data, narrow screens and read-only browsing.

## Scope

Web day navigation, Calendar reads and presentation, related tests and docs. No timer, session or task mutations, live data or deployment.
