---
schema: atelier.item
schema_version: 3
id: lor-lqmz
title: Run all four scheduled assistant jobs on GPT-6.3 Astra
status: in_review
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- 232874b5-ef3b-475e-86c0-595e213f2608
ready: null
trivial: null
caused_by: null
created_at: 2026-12-13T06:37:46.434264326Z
---

## Goal

Use GPT-6.3 Astra for scheduled assistant runs, independently of interactive model settings.

## Done when

- [x] Brief, nightly and queued work start Codex threads on gpt-6.3-astra. Mail uses the same model headlessly.
- [x] Timer schedules and interactive settings stay unchanged. Mail retains run attribution and only acknowledges named messages after successful tool use.
- [x] Tests cover all four launch paths and mail failure handling without touching live queues.

## Scope

Assistant launchers, run attribution, tests and operating notes.

## Report

The four timers take their model from `runner/model.sh`. Brief, nightly and work pass the Codex provider and model to T3. Mail runs `codex exec` outside T3. Its journal links the LoR run ID to the resumable Codex session. Only the final answer reaches the existing mail acknowledgement parser after a completed turn with tool use and a successful exit. The task panel recognizes both old Claude and new Codex unattended writes.

All 331 tests passed, including seven launcher tests with substitute commands. Bash syntax checks and `pnpm typecheck` passed. I generated the ignored route tree with Vite in middleware mode because the main checkout's copy predates /review (lor-iurl). A real headless Astra run with a temporary assistant directory checked LOR_THREAD and returned the synthetic acknowledgement. No timer was started manually, and no live mail or work was claimed.

The installed services point into main. After merge, the next invocation reads the new scripts. Reload user systemd for the corrected service descriptions. The task panel label ships with the next web deployment.
