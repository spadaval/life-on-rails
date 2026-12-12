---
schema: atelier.item
schema_version: 3
id: lor-iwab
title: Let the owner arrange My Day and pin goals and habits on Home and across the Fold
status: building
mission: lor-c0o2
labels: []
priority: medium
blocked_by:
- lor-4s3y
implementers:
- thread:delegated-task:command%3Amcp%3A48fe43e2-ce06-4398-9411-8156b3f9c9aa%3Adelegate-task%3Ad6a3d76a-142b-49bf-b625-e99864d6db22
ready: null
trivial: null
caused_by: null
created_at: 2026-12-12T18:47:38.719414188Z
---

## Goal

Put chosen goals and habits within reach even when they fall outside the default top three.

## Done when

- [ ] The owner can reorder and hide optional My Day sections, pin goals and habits and add configurable Home blocks with timing and logging actions. Choices survive reload and stale ids.
- [ ] On the inner screen a list and its selected detail coexist. The cover keeps the selection through a fold. Check the emulator and shared lab including large text, empty and offline states.

## Scope

Launcher layout, settings, My Day, Home blocks and adaptive app detail in shared Kotlin. Use the existing launcher settings, overview and widget picker. Preserve layouts and gestures. Check overlap with lor-2fkr, lor-znfb and lor-4h34 before starting.
