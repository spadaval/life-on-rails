---
schema: atelier.item
schema_version: 3
id: lor-dt7t
title: Choose the next personal action on Today, see calendar gaps and keep a searchable Notebook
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
created_at: 2026-12-18T03:01:45.294Z
---

## Goal

See what to do next and when there is room for it. Find, read and capture personal notes without managing agent work.

## Ready for review

- [x] Today leads with time and personal actions. Calendar shows timed events and gaps by local day. Secondary destinations and old links still work.
- [x] Notebook can find text, show provenance, capture and edit notes without silently losing pending edits.
- [x] The spec matches the new routes. Automated tests and isolated desktop and narrow browser checks cover the changed flows.

## Scope

Keep changes to LoR web, its data reads, checks and documentation. Keep old links, storage and assistant tools. Leave Android and activation to their owners.

## Report

Today offers Start and Done for a suggested task. Your tasks and Habits come next under the day lanes. Flags stay available. The work queue and inbox are in Assistant, delegated tasks in Goals and running project information in Session details. The five main links fit across a phone, with the rest under More.

Calendar reads the local Google mirror. Busy timed events reserve space even when they do not count as actual time. It labels stale gaps and withholds them for incomplete, unpolled and out-of-window days. While checking history with a running timer, I found the old unbounded JavaScript date broke Postgres reads and edits. Both now handle open intervals directly.

Notebook keeps /notes and page storage. It combines title and path filtering with ranked text excerpts, shows who started and last edited a page, and accepts a note without requiring a title. In-app navigation waits for saves and keeps a failed write or conflict open. A separate opt-in Markdown route is being built independently under lor-i64i. It has not landed, so there is no link dependency here.

At 7144e9eb, pnpm typecheck passed, pnpm test --maxWorkers=2 passed 351 tests, and pnpm test:db passed 252 tests. verify-lor ran today (including Calendar, task completion and habit logging), notes (including an immediate navigation, version clashes and long titles), goals, assistant and clock without browser errors. Screenshots and logs are under /home/supadava/ade-session/2026-12-18/evidence/lor-web/ in the five flow directories. The web copy at 127.0.0.1:3857 uses life_on_rails_test with synthetic data and no live integrations. It stays up for the shared review. No deploy or live writes.

Review 1-0tuv.1 correctly identified that a deselected calendar could mask current gaps forever. Deleting that calendar would cascade to historical events. Commit 40f410d5 clears just its current sync status on deselection and excludes inactive rows from freshness checks. The 14 calendar and Today database tests passed, including deselection, history retention and re-selection. Typecheck passed.
