---
schema: atelier.item
schema_version: 3
id: lor-b16x
title: 'Phase 3b-2: 3-surface launcher default LoR left panel, native quick capture, and swipe-down notification shade'
status: approved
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

- [x] Default 3-surface launcher left panel renders `Needs you` (combining T3 + LoR) and `Today / Next actions` out of the box without manual layout editing.
- [x] Swiping down on Home expands the Android notification shade.
- [x] Native quick capture (`Task` / `Note to inbox` / `Ask agent`) is reachable from the launcher/left panel and posts cleanly to `/device/*` (adding a minimal `/device/capture` endpoint if needed).
- [x] `android/boat-build.sh`, `:homecore:wasmJsNodeTest`, `pnpm test:db`, and emulator verification on `T3_Phone_API35` via `verify-lor` + T3 device tools pass.

## Scope

In: `android/homecore/`, `android/app/src/main/java/com/spadaval/lor/{home/,lor/,agent/,quicksend/,net/}`, `src/server/device.ts`, `tests/`.
Out: Settings/Pairing/Timer unification (`lor-0mxp`), Live Update actions (`lor-kd3j`), real Fold install (`lor-ancv`).

## Report

The first swipe right from Home now shows combined Needs you, Today, Next actions and Quick capture. Task creates an owner task, Note to inbox appends to the inbox page, and Ask agent creates a queued task for the next agent run. T3 Quick send still starts a thread directly. A downward swipe on Home opens Android notifications.

Implementation commit `5b119061` passed the default boat build, capped local `:homecore:wasmJsNodeTest`, typecheck, all 263 unit tests and all 166 database tests. On boat's T3_Phone_API35 emulator against verify-lor on port 3857, a center-screen swipe opened the shade and the default left panel showed a live LoR flag and tasks. All three capture actions succeeded from the emulator and the test database confirmed their destinations. T3 was unpaired during the device check.

Evidence is in `/tmp/lor-b16x-evidence/`: `shade.png`, `panel.png`, `menu.txt` and `writes.txt`. Screenshots came from the bound agent-device command after the hub screenshot failed.

### Responses

1-uhp6.1: fixed in f1d63bd8
