---
schema: atelier.item
schema_version: 3
id: lor-0mxp
title: 'Phase 3b: Unified Android app and 3-surface launcher with one Settings/Pairing, LoR left panel, native capture, shade swipe, and Live Update actions'
status: open
mission: lor-5soc
labels:
- reset
- phase-3
- launcher
priority: medium
blocked_by:
- lor-8lf8
- lor-xs1y
- lor-rn0a
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.862289833Z
---

## Goal

Unify the Android app and 3-surface launcher around one cohesive visual language and one clean interaction model: one Settings screen, one Pairing flow (folding bare-token and Forget into the pairing card, removing user-facing `T3DebugScreen` and the `Dashboard` WebView tab), default left panel populated with LoR content (`Needs you` combining T3 + LoR, plus `Today / Next actions`), swipe-down opening the notification shade, native quick capture (`Task` / `Note to inbox` / `Ask agent`), one consolidated manual timer, and `Approve` / `Deny` action buttons on T3 Live Update notifications.

## Done when

- [ ] `DashboardScreen.kt` (WebView tab) and user-facing `T3DebugScreen.kt` are removed; Settings and Home Settings are unified into one Settings screen with one Pairing card (including bare-token, Cloudflare Access Service Token / LAN backup config, and Forget).
- [ ] Default left panel includes LoR content (`Needs you` combining T3 + LoR, and `Today / Next actions`) out of the box without manual layout setup; swipe-down on Home expands the Android notification shade.
- [ ] Native quick capture (`Task` / `Note to inbox` / `Ask agent`) is available from the launcher/app and posts to LoR's `/device/*` endpoints; Android manual timer is consolidated into one Start/Stop/Switch flow.
- [ ] T3 Live Update notifications include working `Approve` and `Deny` action buttons wired to T3 RPC.
- [ ] `android/boat-build.sh`, `:homecore:wasmJsNodeTest`, and emulator verification on `T3_Phone_API35` via `verify-lor` + T3 device tools pass.

## Scope

In: `android/app/`, `android/homecore/`, `src/server/device.ts` (if capture endpoint needed), `tests/`.
Out: Installing on Sumeet's real Fold (`lor-60nm`).
