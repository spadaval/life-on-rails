---
schema: atelier.item
schema_version: 3
id: lor-doyc
title: Mail retries do not repeat what an earlier attempt already did
status: building
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A85b56b6e-5e7c-422b-9853-e565eebfb657
ready: null
trivial: null
caused_by: null
created_at: 2026-11-10T05:21:29.544756981Z
---

## Goal

A mail run that fails part-way is retried in a fresh session two minutes later, and can repeat what it already did: a second WhatsApp message, a second flagged task (review finding lor-5fz3). Since the runner now clears only the messages a run names as handled, the gap is a run that acted on a message and then died before replying.

## Done when

- [ ] A retried mail run does not repeat a message or flag an earlier attempt already sent for the same Gmail id.
