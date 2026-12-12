---
schema: atelier.item
schema_version: 3
id: lor-hde1
title: Put time, goals and habits within reach on My Day, in the app and on the dashboard
status: approved
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- 81d6a462-6e6f-4393-981c-a6756bb36fae
ready: null
trivial: null
caused_by: null
created_at: 2026-12-12T17:56:14.329121878Z
---

## Goal

Make the current activity, what comes next and goal and habit progress useful without hunting through menus. Give the app a daily purpose again.

## Done when

- [x] My Day leads with current activity and next commitments, surfaces goals, habits and recent time and offers contextual timing. The Agent panel keeps decisions prominent.
- [x] The app opens on Today with Time, Goals and Settings destinations, preserving settings links.
- [x] The dashboard prioritizes current activity, goals and habits, offers contextual starts and a Time view for review and correction.
- [x] The device reads and habit action use real data. Tests cover the new behavior, and the product spec describes the change.

## Scope

Shared launcher and app components, dashboard, device reads, habit logging, tests and documentation. No schema change.

## Report

My Day and the app share a view of the running timer, agenda, weekly goal hours, habit logs and recent sessions. The phone can start or switch timers in place, repeat a session and log each habit occurrence. Quick Capture moved into the header so it cannot cover a habit button. Agent keeps decisions visible and folds longer queues. The app opens on Today and keeps direct links to individual settings pages.

The dashboard puts a smaller clock beside the current and next activity. Today shows three goals and four habits with expansion. Time keeps the full clock, history and editing. Phone Time shows up to twelve recent counted sessions today and opens the web editor for corrections. Timing an event keeps its title and leaves the category open. The device reads and habit writes use existing records and the server's local day. No migration is needed.

All 279 unit and 182 database tests passed. TypeScript passed in the verification copy with its generated route tree. The Today, Goals and clock flows passed against the test server. I checked Today, Time and Goals at 360, 780 and 1440 pixels. The demo fixture matches the server.

The Mac debug build, both app unit suites and homecore tests passed. On the Mac API 35 emulator I checked app navigation, timing a goal, stopping, logging a habit, the My Day swipe and the Agent fixture's queue expansion. I checked the corrected Running label and capture placement after rebuilding. I did not test a physical Fold or deploy to the phone or live server.

After review, all 183 database tests passed, including the goal and note check. The Mac build and both app and shared module suites passed again. The new row matching test passed on Android host and Node. The navigation highlight follow-up is lor-f3d1.

### Responses

- 1-2ims.1: fixed in 7f2dc699377f8dc141ab37dff2c2da3a16749da0
