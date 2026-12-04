---
schema: atelier.item
schema_version: 3
id: lor-b16x
title: 'Phase 3b-2: 3-surface launcher default LoR left panel, native quick capture, and swipe-down notification shade'
status: building
mission: lor-5soc
labels:
- reset
- phase-3
- launcher
priority: medium
blocked_by:
- lor-0mxp
- lor-rn0a
implementers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A0950755b-531d-4fb1-a359-64f7de0bda0b
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:10:53.878266751Z
---

## Goal

Make the 3-surface launcher's default left panel show live LoR content out of the box (`Needs you` combining T3 + LoR, plus `Today / Next actions`), make swipe-down on Home open the Android notification shade, and add native quick capture (`Task` / `Note to inbox` / `Ask agent`) wired to LoR's `/device/*` endpoints.

## Done when

- [ ] Default 3-surface launcher left panel renders `Needs you` (combining T3 + LoR) and `Today / Next actions` out of the box without manual layout editing.
- [ ] Swiping down on Home expands the Android notification shade.
- [ ] Native quick capture (`Task` / `Note to inbox` / `Ask agent`) is reachable from the launcher/left panel and posts cleanly to `/device/*` (adding a minimal `/device/capture` endpoint if needed).
- [ ] `android/boat-build.sh`, `:homecore:wasmJsNodeTest`, `pnpm test:db`, and emulator verification on `T3_Phone_API35` via `verify-lor` + T3 device tools pass.

## Scope

In: `android/homecore/`, `android/app/src/main/java/com/spadaval/lor/{home/,lor/,agent/,quicksend/,net/}`, `src/server/device.ts`, `tests/`.
Out: Settings/Pairing/Timer unification (`lor-0mxp`), Live Update actions (`lor-kd3j`), real Fold install (`lor-ancv`).
