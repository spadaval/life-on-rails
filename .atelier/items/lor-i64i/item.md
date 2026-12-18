---
schema: atelier.item
schema_version: 3
id: lor-i64i
title: Find and capture Markdown notes in one private folder without changing LoR pages
status: in_review
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:149112391462d55dbd0827cd51f93a7c9e1edcbfc545f870ed429294c50ea025
ready: null
trivial: null
caused_by: null
created_at: 2026-12-18T03:09:03.393Z
---

## Goal

The owner can find and read a Markdown file or save a thought in one folder shared with the Library. LoR pages stay local and work as before.

## Ready for review

- [x] File access is off by default. The server exposes only an opt-in boolean for the Notebook link and never creates the configured directory.
- [x] The separate /notebook-files route lists, filters and reads top-level Markdown as inert text and creates a new file only on explicit save. It preserves the draft on failure.
- [x] Temporary fixtures cover ordinary use, conflicts, disabled and unavailable folders, path traversal and links. Existing files remain intact.

## Scope

New route, server functions, filesystem helper, configuration example and tests. The Notebook lane owns the conditional link. No existing routes, database changes, activation, sync or access to private data.

## Report

The owner can search by file name and open a stable link to read one file as text. New file creates a UTF-8 Markdown file with mode 0600. A name conflict keeps the draft. The reader and capture accept up to 1 MiB each. Neither follows links, enters subfolders nor syncs files.

LOR_NOTEBOOK_DIR is empty by default. Use the absolute path to a dedicated, existing private folder. On the Linux host the server pins the folder through /proc/self/fd during each operation and checks its resolved location. The test launchers clear the setting so they cannot inherit an owner's folder. The separate web item can check notebookFilesEnabled() before linking. No private folder was opened or enabled.

pnpm typecheck passed after Vite generated the route tree. All 44 tests in notebookFiles, shots and verify-lor passed. An isolated Vite copy on loopback port 3979 used temporary files, a stub shell, a synthetic assistant response and an unreachable database socket. Chrome exercised the real route and server functions at 1440 and 360 pixels. It covered keyboard filtering, inert links, scripts and embeds after reload, draft protection, a refused overwrite, saving and reopening, and a 180-character name. No horizontal overflow or external requests. A cross-site POST returned 403. The app-wide middleware warning has a follow-up in lor-v2bh.

No production build, shared test server, live service, database, T3 Library or real vault was used. The cross-app link and activation belong to their respective lanes.
