---
schema: atelier.item
schema_version: 3
id: lor-f4wz
title: Keep a local Git copy of a captured note without staging any other file
status: open
mission: lor-kq8r
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T17:58:37.681Z
---

## Goal

Recover one saved thought from local Git without changing what the editor
has staged. Distinguish an existing identical file after a lost reply
from a name conflict and from a confirmed Git copy.

## Ready for review

- [ ] Preserve the existing create and read boundaries and the default file-only mode. Keep a same-name create exclusive. Add a private no-store way to verify an uncertain attempt by exact name and body, with no write or claim of authorship.
- [ ] Opt into a dedicated local ref with an explicit canonical Git root. Test the expected relative path and exact UTF-8 bytes including line endings. An initial snapshot contains only the note. A later save preserves earlier captures.
- [ ] Prove no change to HEAD, working copies except the new file, the shared index, hooks or remotes. Exercise an unrelated staged change, hostile inherited Git settings, concurrent saves and an editor changing a name or body. Never stage the editor's text or replace prior content.
- [ ] Simulate failure after creation. Return the file ID, distinguish the missing Git copy and document explicit recovery. Refuse unsafe roots, paths, links and ambiguous states. Keep private locations and contents out of diagnostics.
- [ ] Document opt-in and restore commands with fictional data. Test the server functions and focused suites and run typecheck. Retain the existing disposable-server guards.

## Scope

File helper, server functions, optional Git recording, examples and tests.
Keep the form usable while the dependent client item is pending. No
automatic reconciliation or change to any branch or tag.
