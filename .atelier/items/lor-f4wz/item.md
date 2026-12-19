---
schema: atelier.item
schema_version: 3
id: lor-f4wz
title: Keep a local Git copy of a captured note without staging any other file
status: building
mission: lor-kq8r
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3Acd745ce1-f49e-4d49-a2db-c862dc0c52ca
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

- [ ] Preserve the existing create and read boundaries and the default file-only mode. Keep a same-name create exclusive. Verify exact name and body only on a CSRF-protected POST with private, no-store responses. Use the listing and bounded reader, never a client-supplied path. Check the private Git copy read-only too. Return only match state, Git outcome and the existing opaque file ID on match. Never echo the contents or claim authorship.
- [ ] Opt into a dedicated local ref with an server-configured absolute canonical Git root. Empty disables all Git work. Never infer a repository from cwd or open the application checkout as the capture target. Test the expected relative path and exact UTF-8 bytes including line endings. An initial snapshot contains only the note. A later save preserves earlier captures.
- [ ] Prove no change to HEAD, working copies except the new file, the shared index, hooks or remotes. Exercise an unrelated staged change, hostile inherited Git settings, concurrent saves and an editor changing a name or body. Never stage the editor's text or replace prior content. Exercise disjoint concurrent paths and a reused name after deletion on disk.
- [ ] Simulate failure after creation. Return the file ID, distinguish the missing Git copy and document explicit recovery. Refuse unsafe roots, paths, links and ambiguous states. Keep private locations and contents out of diagnostics.
- [ ] Document opt-in and restore commands with fictional data. Test the server functions and focused suites and run typecheck. Clear the new Git root in both ui-server.sh and ui-dev.sh and test the guard. Use only a disposable Notebook fixture with its own LOR_ENV_FILE.

## Scope

File helper, server functions, optional Git recording, examples and tests.
Keep the form usable while the dependent client item is pending. No
automatic reconciliation or change to any branch or tag.
