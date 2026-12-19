---
schema: atelier.item
schema_version: 3
id: lor-qk2q
title: Keep the Notes editor on the latest save when a reread arrives late
status: building
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A43f59958-6860-4492-8352-46fe3f4592f1
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T21:11:54.743Z
---

## Goal

Returning to a dirty Notes page must keep the latest save and the text
typed since. The focus read can start before the debounce timer fires
and finish after a save, potentially replacing its status or merging a
head that belongs to that save. Resolve lor-r2pv/1-ntqd.2 before a
file editor starts competing with these same controls.

## Ready for review

- [ ] Demonstrate the race in a repeatable real Notes editor test. Hold
      the response to a focus or manual reread, let a save or newer
      read complete and release the old result. Show that a late success
      or error cannot erase the draft, its new base or a newer refusal.
- [ ] Preserve autosave, typing while a write is running, a lost reply
      followed by explicit reread, actual concurrent changes and the
      owner's choice in a conflict. Never retry an uncertain save just
      because focus returned. Cover clean and dirty navigation.
- [ ] Run focused tests and typecheck. Exercise the actual Notes browser
      and record the verification path, commands and limits.

## Scope

Bound the change to the editor and the focused checks needed to exercise
it. Use existing page APIs and synthetic fixtures. No change to delivery,
the database, writer activation or the look of the app.
