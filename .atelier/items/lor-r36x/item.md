---
schema: atelier.item
schema_version: 3
id: lor-r36x
title: 'Phase D1: Disjoint Agent & My Day pages, full-page auth/error gates, and unified Quick Capture sheet'
status: building
mission: lor-gu0r
labels:
- android
- redesign
- phase-d
priority: high
blocked_by:
- lor-gu38
- lor-3lm3
implementers:
- thread:delegated-task:command%3Amcp%3Aeef553fe-4c1f-4028-be79-3f43877db76f%3Adelegate-task%3Ae2c63c1f-4469-4c43-9862-50071a5aacfb
ready: null
trivial: null
caused_by: null
created_at: 2026-12-10T07:38:51.209455006Z
---

## Goal

Eliminate duplication between the `Agent` and `My Day (LoR)` pages, resolve Sumeet's `lor-hybv` feedback (break up walls of text and fix Fold inner-screen two-halves layout), replace per-section error/empty spam with calm full-page unauthenticated/disconnected gates and quiet stale-data banners, and unify `CaptureButton` and `QuickSend` into one clean, plainly phrased Quick Capture bottom sheet.

## Done when

- [ ] `Agent` and `My Day (LoR)` have strictly disjoint content with scannable cards/spacing (resolving `lor-hybv`'s walls of text and Fold inner-screen awkward halves): **Agent** owns T3 threads, pending approvals, and running/queued agent work; **My Day** owns today's arc/schedule, due tasks, people, and LoR flags (appearing once, not duplicated across both pages).
- [ ] `LorClient`, `LorReads`, and `AgentModel` expose typed per-service states (`Unconfigured`, `AuthRequired`, `Offline`, `Ready`). When a service has never loaded and fails or is unauthenticated, its page renders **one** calm full-page card with a direct CTA (`Open Settings` / `Pair with T3` / `Retry`) and hides broken sections and capture buttons; when cached data is stale, it renders **one** quiet top banner (`Last updated Xm ago · Retry`) with zero per-section error lines or raw HTTP/JSON strings.
- [ ] `CaptureButton`'s `DropdownMenu`+`AlertDialog` and `QuickSend`'s clunky copy are merged into **one** clean Quick Capture bottom sheet with segmented chips (**Task** · **Note** · **Ask Agent**), plain human phrasing (no `"@project to name one"`, no `"The screen goes with it"`), and 48dp controls.
- [ ] Dead pairing/debug copy (e.g. `PairView.kt:30` referencing the deleted debug screen) and duplicate pairing surfaces are cleaned up so Setup/Pairing points consistently to Settings.
- [ ] `docs/v2-product-engineering-spec.md` and `android/homecore/STATES.md` add/update named fixtures for disjoint Agent/My Day, full-page unauthenticated gates, and unified Quick Capture; unit tests (`:homecore:allTests`, `:app:testDebugUnitTest`, `:app:testReleaseUnitTest`), `android/mac-build.sh`, and `T3_Phone_API35` emulator / lab screenshots verify every state.

## Scope

In: `android/homecore/src/commonMain/kotlin/com/spadaval/lor/{agent/,lor/,quicksend/}`, `android/app/src/main/java/com/spadaval/lor/{agent/,lor/,net/LorClient.kt,net/LorReads.kt,quicksend/}`, `docs/v2-product-engineering-spec.md`, `android/homecore/STATES.md`, tests.
Out: Standalone Settings app & Timer widget (`lor-q5rj`).
