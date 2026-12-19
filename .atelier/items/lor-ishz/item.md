---
schema: atelier.item
schema_version: 3
id: lor-ishz
title: Keep failed Notebook saves from publishing partial Markdown
status: in_review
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

- [x] A test stops a write after a prefix reaches disk. No partial note is visible during the write or after failure. Retrying the same name stores the complete draft.
- [x] Concurrent saves and existing files, including dangling links, retain exclusive creation. A successful file is private, readable and byte-for-byte intact.
- [x] Run the Notebook tests, repeat the real short write in a disposable folder and typecheck. Document the filesystem guarantees and any remaining interruption cases.

## Scope

The Linux file-backed Notebook helper and tests. Keep the existing
directory pin, size and encoding rules, error contract, UI and database
untouched. Use only temporary test folders.

## Report

A short write now leaves no Markdown file. The server writes, syncs and
closes a private hidden file in the pinned directory. A hard link publishes
the complete bytes only if the destination is still free. It removes its
own temporary name on success, failure and conflict. No other file is
removed. This requires a filesystem that supports hard links.

The regression test failed on the original helper while the prefix was
visible. A separate Linux child process with a 1,024-byte file size limit
tried to save 8,192 bytes. The original left a visible 1,024-byte note.
The new code left an empty directory. Retrying normally saved all 8,192
bytes under the same name. The eight Notebook tests passed, including
the concurrent writers, dangling links, private permissions and retry.
Vite generated the route tree in middleware mode. `pnpm typecheck` and
`pnpm test --maxWorkers=1` passed (365 tests).

A process killed before cleanup can leave a hidden temporary name. If
publication already succeeded, the reader deliberately hides hard-linked
files. In that case inspect both names and confirm they refer to the same
inode before removing the temporary link. No live folder, service, database
or browser was involved. This change does not persist an unsent browser draft.
