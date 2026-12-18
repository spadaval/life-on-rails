---
schema: atelier.item
schema_version: 3
id: lor-4j6q
title: Keep My Day and Today personal and put live T3 requests first on Agent
status: in_review
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:e4720080f71aa90b7ce647c390c19f0f247c4b09aabfe05488f5d11aa6452c30
ready: null
trivial: null
caused_by: null
created_at: 2026-12-18T03:03:15.389Z
---

## Goal

Let the owner check the day between interruptions without managing agent work. On Agent, make it easy to see which T3 threads need a decision and where each request comes from.

## Ready for review

- [x] My Day and Today keep personal actions, layout and access to Assistant without previewing its work queue or listing delegated tasks as personal work.
- [x] Agent separates pending T3 decisions from failures and running or historical work, preserves request targets, and identifies the project and thread on both Fold sizes.
- [x] Native tests and synthetic lab checks cover both flows, including offline or stale state. Evidence records what was driven.

## Scope

Android app and shared homecore UI, tests and fixtures. No backend, pairing, layout migration, live service or device changes.

## Report

The owner can now check either personal day with an active Assistant queue without seeing its work, decisions or message bodies. My Day opens Inbox beside Capture. Today keeps the app's Assistant tab. Only current unread messages light it. Both use the owner's existing arrangement. The personal task counts and rows exclude delegated tasks, including completions and pending assignment changes. Explicit flags still have Done and Seen in one place. Show project details keeps the working list and thread links reachable while a timer runs.

Agent counts unanswered requests only after a live snapshot. A thread exposes one request at a time and names a hidden child's actual project, title and parent without changing the response target. Ended turns' stale blocking requests no longer mask a live child. Recent failures have their own section and a successful response stops saying waiting before the shell catches up. Actions, pairing, settings and layout storage are unchanged.

Ran android/mac-build.sh with default tasks on the Mac. The APK and lab bundle built. All 353 homecore Android host tests, 351 Wasm tests and 176 app tests in each of debug and release passed. The tests cover mixed assignments and flags, capped lists, counts before refresh, Assistant unread state, the running project's delegated next step, child request identity, answered cards, ended turns and stale counts.

Drove the synthetic shared Compose lab on cover and inner screens. Checked Inbox, Capture typing and cancellation, logging a habit, showing and hiding project details, stopping a timer, ticking and reopening a task, selecting a thread, answering, denying and a disconnected approval. Task counts moved from 24 to 23 and back. Checked large type, long titles and pale and dark wallpapers. Screenshots, test totals and reproduction commands are in the local session evidence under android.md and android/. No live data, native activity launch, emulator or real device install. The lab draws the shared page content without the Android tab bar.
