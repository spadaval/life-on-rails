---
schema: atelier.item
schema_version: 3
id: lor-f3d1
title: Keep Today and Time highlighted when opening a date, brief or session
status: open
mission: null
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-12T18:19:59.977754506Z
---

## Goal

Show which dashboard view is open even when a link selects a day or opens an editor. Review lor-hde1, finding 1-2ims.2, identified that exact search matching drops the highlight when other query parameters are present.

## Done when

- [ ] On the desktop rail and mobile header, only Time is active on /?view=time with a date, block or observation selected.
- [ ] Only Today is active on / with a date or brief selected. Other routes keep their current highlights.
- [ ] The dashboard screen check covers both cases.

## Scope

Determine the active link from the route and view. Preserve links and editor state.
