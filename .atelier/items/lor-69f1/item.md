---
schema: atelier.item
schema_version: 3
id: lor-69f1
title: Review unknown commands in T3 and make one timer action stand out on My Day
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
created_at: 2026-12-18T03:30:45.419Z
---

## Goal

The owner can review the actual request before deciding, tell the next appointment from a suggested task and see which Start opens the timer picker.

## Ready for review

- [x] When command and target are unavailable, Agent and notifications direct review to T3. Neither offers blind approval. Deny and question responses still reach their original requests.
- [x] My Day and Today distinguish calendar events from suggestions and have one primary Start. Row timers remain accessible in one tap. Page dots never cover the settled Agent or My Day pages.
- [x] The lab distinguishes unrelated synthetic running and queued records. Verify both Fold sizes and cover the decisions with native tests.

## Scope

Android launcher, its shared Compose surfaces, notification actions, fixtures and launcher gesture checks. No service, data, layout, pairing or deployment changes.

## Report

The T3 request summary lacks a verified command and target. Agent and Live Updates now link to the originating T3 thread for review. The link cannot select an individual request. LoR can still deny and answer questions. It cannot send an approval, even from an older notification. The launcher reports when T3 is absent. A notification without a valid app link offers only Deny.

Calendar and Suggestion now have separate labels. The picker owns Start and rows have named 48 dp play controls. A live timer still has an explicit Switch. Page dots overlapped a habit visually and had no gesture handler. They clear when the scrollable pages settle. The repeated task title belonged to two unrelated lab records. Renamed the running sample and verified that a linked task takes precedence over its queue timestamp.

Ran android/mac-build.sh on the Mac. The APK and lab built. All 355 Android host tests, 353 Wasm tests and 177 app tests in each of debug and release passed. Tests include stale approval broadcasts, authenticated notification actions, request IDs, duplicate taps and the two distinct fixture records.

Drove the synthetic Compose lab on both Fold sizes, including Review in T3 without deciding, Deny, Answer, disconnected state, the timer picker, three row starts, a habit, completing and reopening a task and swiping from the former dot position. The lab simulates the T3 destination. It cannot prove that a given T3 app or provider shows complete details. No install, real data or service change. The session's android-council directory holds the screenshots and test totals.
