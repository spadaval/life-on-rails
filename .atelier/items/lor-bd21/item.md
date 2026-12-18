---
schema: atelier.item
schema_version: 3
id: lor-bd21
title: Put the morning priority first and keep personal notes distinct from shared files
status: approved
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:52c3a51bd857358f97048b5c97b8b30ca25f8c5b6a323f5322b477c0398755bb
ready: null
trivial: null
caused_by: null
created_at: 2026-12-18T03:25:28.612Z
---

## Goal

Make the priority visible alongside the next available time. Read Notebook excerpts easily and reach the separate Markdown directory only on purpose.

## Ready for review

- [x] The morning priority and a single suggested start lead Today. Alternatives, flags, capture and timer controls stay reachable. Unknown lengths make no claim to fit.
- [x] The 09:00 demo lists only elapsed sessions on Time and shows the same counted total on Today. Calendar distinguishes expired gaps from available time.
- [x] Notebook shows readable excerpts and offers Markdown files only on opt-in. A reopened text-only capture has a heading and an accessible editor name. Both settings have been tested with synthetic data.

## Scope

Keep the existing dashboard and local capture paths. Use the opt-in server flag from lor-i64i. Do not change how time is counted, local note storage, or the real owner's settings.

## Report

Today puts the brief’s first sentence beside the next available time. The suggestion has one prominent Start. Opening “Why and alternatives” shows the ranking reason, other choice and any break. The suggestion is separate from the brief because a sentence in a brief does not identify a task. Unknown durations read “No time estimate”. The personal flag panels on Today and Goals say “Flagged for you”.

The two screenshots used different fixtures. At 09:00 the full-day demo contains a 35-minute spec session and a 20-minute lesson. Both count, for 55 minutes today. Actual, the arc, Sessions and phone time now show only elapsed time. The original bounds are still available to the editor. At 15:30 the scripted Calendar day has a different schedule. Earlier gaps are labelled as gaps, the current row shows remaining time and future openings keep their full length.

Notebook uses link labels or page titles in excerpts, including when Postgres cuts off the last brackets. Reopening a text-only note now uses its saved title as the heading and editor name. The new link to Markdown files reads only the opt-in flag until followed. New note continues to create a local LoR page. In the isolated review copy the file route uses two synthetic notes in a temporary directory. No live configuration or data changed.

The code is in f8a2f43a and 7b31ed03. The calendar review record in e0b4cf44 closes an already fixed finding from lor-dt7t.

verify-lor ran the Today, Calendar, Notebook, Goals and clock checks without browser errors. The 09:00 test follows the Time link and checks all six rows including the 08:25–09:00 stay. The note test checks the heading and accessible textbox name after reopening at phone width. The temporary file exercise checked the link disabled and enabled, then read and created Markdown and returned to local pages. Screenshots and logs are in /home/supadava/ade-session/2026-12-18/evidence/lor-web/followup/. The shared demo stays available at http://127.0.0.1:3857/?at=09:00.

The 253 database tests passed after the phone time change. The last commit changes only presentation, the browser checks and documentation. The shared test database and the review server are in use by other lanes. The browser logs and screenshots above can be reviewed without resetting either.

Typecheck passed at 7b31ed03. All 359 unit tests passed before that browser-only follow-up. The final single-worker repeat is queued under the shared resource lock.

Gemini 4 Neon approved round 1. Both deferred findings were reproducible. Commit 240a7f68 keeps a live timer visible at its exact start but omits closed fill with no elapsed time. It restores the standalone Panel around earlier briefs. After the fixes, typecheck and all 360 unit tests passed with one worker, including the new boundary regression. The last browser pass predates those two fixes. Port 3857 was released to the People lane at the coordinator’s request, with the screenshots and logs preserved.
