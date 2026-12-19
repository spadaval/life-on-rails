---
schema: atelier.item
schema_version: 3
id: lor-ishz
title: Keep failed Notebook saves from publishing partial Markdown
status: building
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T17:35:28.425Z
---

## Goal

A failed save must leave the requested name free for the intact draft.
At cc6b5108, limiting a writer to 1,024 bytes during an 8,192-byte save
returned unavailable but exposed the first 1,024 bytes as a Markdown
file. Retrying the same name then failed with a conflict.

## Ready for review

- [ ] A test stops a write after a prefix reaches disk. No partial note is visible during the write or after failure. Retrying the same name stores the complete draft.
- [ ] Concurrent saves and existing files, including dangling links, retain exclusive creation. A successful file is private, readable and byte-for-byte intact.
- [ ] Run the Notebook tests, repeat the real short write in a disposable folder and typecheck. Document the filesystem guarantees and any remaining interruption cases.

## Scope

The Linux file-backed Notebook helper and tests. Keep the existing
directory pin, size and encoding rules, error contract, UI and database
untouched. Use only temporary test folders.
