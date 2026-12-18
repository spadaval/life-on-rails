---
schema: atelier.item
schema_version: 3
id: lor-v2bh
title: Check same-origin protection on LoR’s remaining TanStack server functions
status: open
mission: null
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-18T03:16:57.799Z
---

## Goal

Ensure a different site cannot trigger a LoR write through a TanStack server function.

## Ready for review

- [ ] Confirm how the installed version protects writes and cover the intended behavior with synthetic requests.
- [ ] Legitimate browser requests work through LoR's supported origins. Device and CLI requests still work.

## Scope

The Vite fixture for lor-i64i emitted TanStack Start's warning that no app-wide CSRF middleware is installed. The file capture POST uses its own middleware. The warning alone does not establish that another write is exploitable. Check the remaining server functions before changing global middleware in src/start.ts.
