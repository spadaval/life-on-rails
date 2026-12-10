---
schema: atelier.item
schema_version: 3
id: lor-r36x
title: 'Phase D1: Disjoint Agent & My Day pages, full-page auth/error gates, and unified Quick Capture sheet'
status: open
mission: lor-gu0r
labels:
- android
- redesign
- phase-d
priority: high
blocked_by:
- lor-gu38
- lor-3lm3
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-10T07:38:51.209455006Z
---

## Goal

Eliminate duplication between the `Agent` and `My Day (LoR)` pages, replace per-section error/empty spam with calm full-page unauthenticated/disconnected gates and quiet stale-data banners, and unify `CaptureButton` and `QuickSend` into one clean, plainly phrased Quick Capture bottom sheet.

## Done when

- [ ] `Agent` and `My Day (LoR)` have strictly disjoint content: **Agent** owns T3 threads, pending approvals, and running/queued agent work; **My Day** owns today's arc/schedule, due tasks, people, and LoR flags (appearing once, not duplicated across both pages).
- [ ] `LorClient`, `LorReads`, and `AgentModel` expose typed per-service states (`Unconfigured`, `AuthRequired`, `Offline`, `Ready`). When a service has never loaded and fails or is unauthenticated, its page renders **one** calm full-page card with a direct CTA (`Open Settings` / `Pair with T3` / `Retry`) and hides broken sections and capture buttons; when cached data is stale, it renders **one** quiet top banner (`Last updated Xm ago · Retry`) with zero per-section error lines or raw HTTP/JSON strings.
- [ ] `CaptureButton`'s `DropdownMenu`+`AlertDialog` and `QuickSend`'s clunky copy are merged into **one** clean Quick Capture bottom sheet with segmented chips (**Task** · **Note** · **Ask Agent**), plain human phrasing (no `"@project to name one"`, no `"The screen goes with it"`), and 48dp controls.
- [ ] Dead pairing/debug copy (e.g. `PairView.kt:30` referencing the deleted debug screen) and duplicate pairing surfaces are cleaned up so Setup/Pairing points consistently to Settings.
- [ ] Unit tests (`:homecore:allTests`, `:app:testDebugUnitTest`, `:app:testReleaseUnitTest`) and `assembleDebug` (built on `mac`, or `boat` fallback) pass cleanly.

## Scope

In: `android/homecore/src/commonMain/kotlin/com/spadaval/lor/{agent/,lor/,quicksend/}`, `android/app/src/main/java/com/spadaval/lor/{agent/,lor/,net/LorClient.kt,net/LorReads.kt,quicksend/}`, tests.
Out: Standalone Settings app & Timer widget (`lor-q5rj`).
