---
schema: atelier.item
schema_version: 3
id: lor-dwp5
title: Keep ordinary dated files editable without replacing a concurrent draft
status: building
mission: lor-wogz
labels: []
priority: medium
blocked_by:
- lor-uda1
implementers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3Afce67655-dcc1-4f0d-9aa6-f0a1ad500f97
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T20:08:54.558Z
---

## Goal

A daily or weekly original opens as ordinary Markdown. An editor can
work on a note, close it and return control without losing another edit.

## Ready for review

- [ ] Materialize the committed bodies under the chosen prefix. Check
      exact bytes including a missing final newline. Cover symlink and
      hardlink refusal, traversal and moved directories. Refuse an
      unrelated destination and preserve the index, staged and unstaged
      edits, HEAD and other refs.
- [ ] Add per-note edit, status and import controls per decisions.md.
      Keep another note writable. Refuse app edits during ownership,
      survive a restart and reject a stale return. Include a no-op, an
      edit made without a session, a missing file and a later edit.
- [ ] Interrupt file publication and race an external replacement. Verify
      both versions remain recoverable. Demonstrate safe recovery after
      a published commit and test with a dirty index. Do not retry on
      unexplained divergence or erase a work file to fix it.
- [ ] Include files, pinned history and pending drafts in a private,
      restorable backup. Restore in isolation. Exercise reversal and
      test unrelated vault and database data. Document the operator
      sequence and remaining limits. Run writer checks and typecheck.
- [ ] Use a normal editor-style rename with and without a session. Test
      unowned import against the expected version and file digest. Keep
      a displaced draft through interruption and restore. Verify file
      attribution, no UI amend, new-file refusal and a changing backup.

## Scope

Use lor-uda1 for publication and receipt handling. No general file
sync, remote access, editor plugin or live deployment.
