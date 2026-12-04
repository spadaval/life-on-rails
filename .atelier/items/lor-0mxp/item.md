---
schema: atelier.item
schema_version: 3
id: lor-0mxp
title: 'Phase 3b-1: Unified Android Settings, Pairing card, consolidated timer, and removal of Dashboard WebView & T3Debug'
status: approved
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

- [x] `DashboardScreen.kt` (WebView tab) and user-facing `T3DebugScreen.kt` are removed from navigation and code.
- [x] `SettingsScreen.kt` and `HomeSettingsActivity.kt` are unified into one Settings screen using `DESIGN.md` color/type tokens with one Pairing card (folding bare-token, Cloudflare Access Service Token, LAN backup config, and Forget).
- [x] Android manual timer (Tile, Screen, and Panel) is consolidated around one shared Start/Stop/Switch state and UI flow.
- [x] `android/boat-build.sh`, `:homecore:wasmJsNodeTest`, and emulator verification on `T3_Phone_API35` via `verify-lor` + T3 device tools (checking Settings/Pairing and Timer screenshots against `DESIGN.md` tokens) pass.

## Scope

In: `android/app/src/main/java/com/spadaval/lor/{MainActivity.kt,ui/,home/HomeSettingsActivity.kt,tile/,t3/}`, `android/homecore/`.
Out: Default left panel LoR content, native capture, swipe-down shade (`lor-b16x`), Live Update actions (`lor-kd3j`), and installing on Sumeet's real Fold (`lor-ancv`).

## Report

Home and the app open the same Settings tab. Its Pairing card contains LoR and backup credentials, T3 token/link and QR pairing, and Forget for a saved T3 session. Dashboard and T3 debug are gone from the app and lab navigation. Transport tests cover the missing backup address and Cloudflare redirect messages.

The tile shows timer status and opens Timer. The screen and panel share controls, a reply model, and one process-wide writer. Switching sends one start request, which closes the previous block and starts its replacement in the server transaction.

Implementation `2c5461dc` passed the default boat build, including the APK and production lab bundle. All 754 tests passed (139 Android debug, 139 Android release, 239 homecore Android host, 237 Node/Wasm). The separate capped local Node/Wasm run passed.

Verified the APK on boat's T3_Phone_API35 with verify-lor against the test server on port 3857. The Mac had a Fold emulator running. Test connection succeeded, and Start → Project C → Switch → Project B → Stop returned to idle. The device hub screenshot command failed twice with “The device hub could not complete the request.” The bound agent-device CLI captured the Settings and Timer PNGs. Visual inspection confirmed the dark surfaces, amber actions and Saira typography. Evidence: `/tmp/lor-verify/lor-0mxp-2c5461dc/` (settings.png, timer-running.png, switched.txt, stopped.txt and install.json).

### Responses

1-ic37.1: fixed in c6c046bc
