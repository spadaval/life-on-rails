---
schema: atelier.item
schema_version: 3
id: lor-1rwj
title: "tests/db/voice.test.ts: a note search for remembered words ranks the agent page first"
status: open
mission: null
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-26T07:24:01.864Z
---

## Goal

`pnpm test:db:fast` passes on `main` again. On 26 December 2026 one database test fails there, at `57b86b4e` and before any change of mission lor-a2s1: "finds notes in any folder by remembered words, with the lines that match" in `tests/db/voice.test.ts`. A search for "why did we choose the ubersee pier over the harbor?" returns `Wiki/agent.md` first, where the test expects `Programs/Night boat.md`. The implementer of lor-nc5h saw it with and without their change.

## Ready for review

- [ ] The cause is named: whether the seeded agent page gained words the query matches, or the ranking in `voiceSearch` changed.
- [ ] The search ranks the note that answers the question first, or the test's fixture is corrected, whichever the cause calls for.
- [ ] `pnpm test:db:fast` passes.

## Scope

- `tests/db/voice.test.ts`, the voice search it covers, and the seeded pages if they are the cause.
