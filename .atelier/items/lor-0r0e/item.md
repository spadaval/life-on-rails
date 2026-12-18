---
schema: atelier.item
schema_version: 3
id: lor-0r0e
title: Read every People field on a phone and turn a search into a draft note
status: building
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:68faa147a383eb90feeac94f0d6063dafabdc15c1082d4b972d176c17e7ae5ca
ready: null
trivial: null
caused_by: null
created_at: 2026-12-18T03:37:02.113Z
---

## Goal

See a person's details and adjust their cadence on a phone without scrolling sideways. Turn search text into a personal note only when deliberately saved.

## Ready for review

- [ ] At 390×844 all six filters align and each person shows the same five fields and labelled keyboard controls as the wide table. Changing cadence leaves mail priority alone.
- [ ] Search has one search field, gives one result the full row, and keeps existing actions alongside New note.
- [ ] New note opens the Notebook editor with the submitted words editable. Searching, opening and cancelling write nothing. Saving a text-only draft works with lor-bd21.
- [ ] Regression checks exercise both widths and deliberate capture against the isolated test server.

## Scope

People list, Search and its header, minimal Notebook handoff, and their checks. No changes to mail behavior, global navigation or live data. Serialize all test database and verify-lor work with flock /tmp/ade-lor-verify.lock and leave any active web run alone.
