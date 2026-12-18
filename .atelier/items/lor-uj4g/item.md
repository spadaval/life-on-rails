---
schema: atelier.item
schema_version: 3
id: lor-uj4g
title: Open Assistant on personal messages and keep work behind a switch
status: in_review
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:149112391462d55dbd0827cd51f93a7c9e1edcbfc545f870ed429294c50ea025
ready: null
trivial: null
caused_by: null
created_at: 2026-12-18T03:33:45.862Z
---

## Goal

On phone or desktop, open Assistant to ask a personal question, read a message or reply. See what needs an answer without sorting through the work queue.

## Ready for review

- [x] Both sizes open on the inbox. Waiting questions are easy to reach. An explicit switch reveals proposals, work and history.
- [x] Legacy queue, filter, item and reply links still open their targets. Switching views keeps drafts, and a hidden inbox sends no read receipt.
- [x] Browser checks cover the inbox, reply and decision flows on isolated data and retain the existing action and delayed-send checks.

## Scope

Assistant route, dedicated inbox components, tests, Assistant browser flow and corresponding docs. Keep Today flag actions, server, mobile app and other screens unchanged. No live handoff.

## Report

Assistant opens on messages and the composer at both widths. The first waiting question and a count lead to the decisions that need an answer. Work queue retains the existing filters, proposals, history and controls. The switch keeps drafts mounted. A direct item or view link opens work without acknowledging messages, and a reply link targets its message. A missing reply target blocks sending until the owner cancels the reply. Send failures stay distinct from stale data.

The existing Today flag actions, data contract and Android app are unchanged. The updated Assistant browser flow still verifies owner answers, approval, title width, read receipts and a delayed send. It also checks legacy links, hidden inbox behavior, switching with a draft, targeted replies and a refused send. Message sends were intercepted in the browser.

All 15 Assistant tests, 21 channel and work database tests and pnpm typecheck passed. The browser flow passed in Chrome at 390 by 844 and 1500 by 950 against a Vite test server at 127.0.0.1 port 3979 with an isolated PostgreSQL cluster on a temporary Unix socket. No shared database, port 3857, real handoff, phone or deployment. Only the web interface was exercised.
