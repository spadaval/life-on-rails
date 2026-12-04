---
schema: atelier.item
schema_version: 3
id: lor-t9fo
title: The T3 Live Update says what the approval is for
status: open
mission: null
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T06:29:01.879175608Z
---

## Goal

A T3 Live Update with Approve and Deny buttons (lor-kd3j) says only "Waiting for your approval", so Sumeet answers from the shade without knowing whether the thread asks to run a command or change a file. The agent page's card already says it ("Asks to run a command", `android/homecore/.../agent/AgentPageView.kt`). The notification should say the same, from the request's `kind`, which is already on `LiveTurn.approval`. Found in the review of lor-kd3j (finding 2).

## Done when

- [ ] A Live Update with approval buttons names what the request asks for, in the same words as the agent page's approval card.
- [ ] `LiveTurnsTest` covers the text for a command and for a file change.

## Scope

In: `android/app/src/main/java/com/spadaval/lor/live/`, `android/app/src/test/java/com/spadaval/lor/live/`.
Out: showing the command itself, which the shell does not carry.
