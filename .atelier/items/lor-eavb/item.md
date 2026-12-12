---
schema: atelier.item
schema_version: 3
id: lor-eavb
title: Show the right tasks on My Day and Today and explain what the timer saved
status: in_review
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- 81d6a462-6e6f-4393-981c-a6756bb36fae
ready: null
trivial: null
caused_by: null
created_at: 2026-12-12T06:59:11.778879223Z
---

## Goal

Show owner tasks once regardless of who created them. Let someone start a timer on a short phone screen and know whether stopping it saved any time.

## Done when

- [x] The last picker option is reachable at 360 by 320 and a failed load gives a way out.
- [x] Stop distinguishes saved time, a discarded short session and a timer already stopped elsewhere. Undo remains available for a short stop.
- [x] My Day receives assignment regardless of who created a task. Due soon reserves its six slots for the owner's unflagged tasks, keeping completed rows and the full count.

## Scope

Dashboard timer, Today and the task rows shared with the launcher.

## Report

My Day hid tasks the agent created for the owner. The shared task row now reports current assignment. Today uses the same field and shows flagged and delegated work once, with due dates and links. In the five-task fixture this removes three duplicate rows.

The web picker scrolls on short screens and explains a load failure. Stop reads the server snapshot to distinguish a saved session, a short one and a timer already stopped.

The 26 device database tests passed. The Today flow passed with no browser errors (log /tmp/eavb-final/today.log), including 360 by 320, saved and short stops and Undo. Chrome also passed offline picker recovery and a two-tab stop against the test server. TypeScript passed in the built copy. Android changes are comments only. No device run. The full-queue action is tracked in lor-4h34.
