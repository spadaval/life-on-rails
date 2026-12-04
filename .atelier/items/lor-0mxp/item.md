---
schema: atelier.item
schema_version: 3
id: lor-0mxp
title: 'Phase 3b-1: Unified Android Settings, Pairing card, consolidated timer, and removal of Dashboard WebView & T3Debug'
status: building
mission: lor-5soc
labels:
- reset
- phase-3
- launcher
priority: medium
blocked_by:
- lor-8lf8
- lor-xs1y
implementers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A35b2ffc7-f218-4b33-9efa-92f4254fdf53
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.862289833Z
---

## Goal

Unify the Android app shell, Settings/Pairing, and manual timer using `DESIGN.md` tokens: drop the `Dashboard` WebView tab and user-facing `T3DebugScreen`, merge `SettingsScreen` and `HomeSettingsActivity` into one Settings screen with one Pairing card (folding bare-token, Cloudflare Service Token, LAN backup config, and Forget), and consolidate the Android manual timer across Tile, Screen, and Panel into one Start/Stop/Switch flow.

## Done when

- [ ] `DashboardScreen.kt` (WebView tab) and user-facing `T3DebugScreen.kt` are removed from navigation and code.
- [ ] `SettingsScreen.kt` and `HomeSettingsActivity.kt` are unified into one Settings screen using `DESIGN.md` color/type tokens with one Pairing card (folding bare-token, Cloudflare Access Service Token, LAN backup config, and Forget).
- [ ] Android manual timer (Tile, Screen, and Panel) is consolidated around one shared Start/Stop/Switch state and UI flow.
- [ ] `android/boat-build.sh`, `:homecore:wasmJsNodeTest`, and emulator verification on `T3_Phone_API35` via `verify-lor` + T3 device tools (checking Settings/Pairing and Timer screenshots against `DESIGN.md` tokens) pass.

## Scope

In: `android/app/src/main/java/com/spadaval/lor/{MainActivity.kt,ui/,home/HomeSettingsActivity.kt,tile/,t3/}`, `android/homecore/`.
Out: Default left panel LoR content, native capture, swipe-down shade (`lor-b16x`), Live Update actions (`lor-kd3j`), and installing on Sumeet's real Fold (`lor-ancv`).
