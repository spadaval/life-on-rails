---
schema: atelier.item
schema_version: 3
id: lor-4pte
title: Fail web verification when a local stylesheet or script fails to load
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
created_at: 2026-12-18T04:18:14.526Z
---

## Goal

A web check must fail when an app stylesheet or script fails to load, even if the page's words and controls still pass the flow.

## Ready for review

- [x] Named flows and individual page screenshots catch failed same-origin stylesheets and scripts on primary and secondary pages. Logs identify the asset path without its query, fragment or credentials.
- [x] The screen command returns a failing exit code with consistent JSON for asset failures. Unrelated console errors and intentional API failures remain diagnostic.
- [x] A focused regression covers failure and success using only synthetic test assets.

## Scope

Keep changes to the verification tools, their documentation and tests. Leave product code, release evidence and the shared review service alone.

## Report

Commit ce9368e6 makes named flows and path screenshots share the browser setup and asset checks. Every context, including the separate phone context, listens for failed requests and HTTP responses. Local stylesheet and script failures, including a successful HTML response in place of an asset, set exit 1. The CLI reports ok false, browser_errors true and an asset_errors list of paths and reasons. It keeps screenshots. API errors and unrelated console messages stay diagnostic.

The real Chrome regression in tests/verify-lor-assets.test.mjs passed. The negative case caught a stylesheet 404 and two broken popup scripts (wrong MIME and network failure). The positive case loaded valid CSS and JS while an API call returned 404. It also checked that the query marker stayed out of the log and JSON. The 40 existing CLI and verify-lor tests passed with one worker.

The separate synthetic clock reproduction passed every flow assertion and saved all four screenshots. The missing stylesheet alone made screen clock exit 1 with one deduplicated path. See /home/supadava/ade-session/2026-12-18/evidence/lor-verify-assets/ for assets.log, unit.log, clock-result.log, clock/clock.log, screenshots and the reproduction script. Both checks used short-lived private loopback fixtures with no database connection or live integrations. No product or release files changed.

Gemini 4 Neon approved the change and identified a timing risk in the popup fixture. The primary page could finish before the popup. Commit d3566a27 holds the fixture response open until the popup signals completion after both script requests. The browser regression passed again. The checker and CLI are unchanged since review.
