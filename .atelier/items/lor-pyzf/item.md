---
schema: atelier.item
schema_version: 3
id: lor-pyzf
title: Review and import one journal file without printing every note
status: building
mission: lor-wogz
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Ac4a0897e-31af-4b56-83d0-ee4a634df86a
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T23:23:18.019Z
---

## Goal

A person saved a day or week in an ordinary Markdown editor. Let them
see what changed and accept just that file without assembling operator
flags or printing the contents of every other note.

## Ready for review

- [ ] Give the local operator a short command. A status list omits bodies,
      diffs, titles and machine paths. Review shows just the requested
      note's relative path, base, escaped changes and exact import command.
      Keep the display faithful for CRLF, a missing newline and Unicode.
- [ ] Reuse the dated writer and its file checks. Import only after the
      operator supplies the reviewed base and digest. Detect a changed file,
      a stale version, a missing file, pending recovery and a repeated
      import. Preserve another page's drafts, all prior versions and the index.
- [ ] Cover both an ordinary editor save and a claimed session. Document
      saving and closing the editor and how to resume a clean session.
      Do not let the helper enable the writer, resolve a displaced file
      or assume that a disconnected editor closed.
- [ ] Use synthetic repositories and a disposable socket database. Check the
      actual command, disabled and reversed modes, output privacy, tests,
      typecheck and repository checks. Document safe local setup and removal.

## Scope

A local command over the existing dated operator API. No new HTTP surface,
background jobs, changes to the thin client or changes to enrollment,
deployment or writer semantics. A source checkout cannot implicitly read
the operator's configuration or run against a serving database.
