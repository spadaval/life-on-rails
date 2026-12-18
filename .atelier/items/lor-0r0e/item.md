---
schema: atelier.item
schema_version: 3
id: lor-0r0e
title: Read every People field on a phone and turn a search into a draft note
status: in_review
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

- [x] At 390×844 all six filters align and each person shows the same five fields and labelled keyboard controls as the wide table. Changing cadence leaves mail priority alone.
- [x] Search has one search field, gives one result the full row, and keeps existing actions alongside New note.
- [x] New note opens the Notebook editor with the submitted words editable. Searching, opening and cancelling write nothing. Saving a text-only draft works with lor-bd21.
- [x] Regression checks exercise both widths and deliberate capture against the isolated test server.

## Scope

People list, Search and its header, minimal Notebook handoff, and their checks. No changes to mail behavior, global navigation or live data. Serialize all test database and verify-lor work with flock /tmp/ade-lor-verify.lock and leave any active web run alone.

## Report

People keeps one table and one set of controls. Below 860px of available space the rows stack with visible labels. The six filter links form a grid. Cadence and priority still write separate fields. The page header shows how many contacts are on screen.

Search keeps the timer and quick add, hides its own global search shortcut and gives a lone result the full row. New note passes the full submitted query through browser history state. Notebook consumes it once as editable text. Save note remains the first write. The Markdown files link and the text-only note heading from lor-bd21 are intact.

The people and search verify-lor flows passed on clean commit 6b04b881 after merging main. Chrome used 390×844 and 1500×950 viewports on the isolated test server. Tab reached cadence and the separate mail checkbox. Editing a cadence preserved both off and on priorities. Cancel and reload discarded the draft. Saving the next draft preserved its body and reopened it with the first line as the editor name. No physical device, live data or service changes.

Evidence and logs are in /home/supadava/ade-session/2026-12-18/evidence/people/README.md. The isolated server is down. Use those captures for review. Any local compile, build, test, browser or merge check takes flock -o /tmp/ade-resource.lock first. Test database and port 3857 operations also take flock -o /tmp/ade-lor-verify.lock second for the whole run, only when the port is free.
