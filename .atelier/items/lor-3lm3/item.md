---
schema: atelier.item
schema_version: 3
id: lor-3lm3
title: 'Phase B: Fluid gestures, drawer horizontal pager, and distinct swipeable My Day & Agent pages'
status: building
mission: lor-gu0r
labels:
- android
- redesign
- phase-b
priority: high
blocked_by:
- lor-gu38
implementers:
- thread:delegated-task:command%3Amcp%3Aeef553fe-4c1f-4028-be79-3f43877db76f%3Adelegate-task%3Af5e801d9-47f3-4c33-8acf-9baef6e7799e
ready: null
trivial: null
caused_by: null
created_at: 2026-12-10T07:38:51.092257869Z
---

## Goal

Make launcher gestures feel light, predictable, and responsive on the Fold: tune horizontal/vertical swipe commit physics, fix canceled-swipe and stray shade-pull bugs, add horizontal tab swiping in the App Drawer, wire `Panel.Lor` (`My Day`) into `launcherPanels()` so `Agent` and `My Day` are two distinct swipeable pages left of Home (`Home ← My Day ← Agent`), fix drawer search focus/stale-tap bugs, preserve Fold scroll state across width changes, and remove the accidental empty-home double-tap QuickSend trigger while keeping intentional Home-press / Assistant capture entry.

## Done when

- [ ] `Motion.kt` and `Follow.kt` tune horizontal/vertical swipe physics (starting values: `min(20% width, 64.dp)` or `>= 350 dp/s` after `16.dp` travel with `1.25×` axis-dominance lock); cancellation snaps back to origin instead of committing navigation; notification shade expansion requires deliberate downward travel (`>= 36.dp`) on release.
- [ ] App Drawer supports smooth horizontal swiping between category tabs synced with `TabBar` (`>= 48.dp` tab touch targets).
- [ ] `LauncherPages.kt` and `HomeScreen.kt` wire `Panel.Lor` (`My Day`) into `launcherPanels()` as its own swipeable page between `Agent` and `Home` (`Agent ↔ My Day ↔ Home pages`) — migrating existing `layout.json` files seamlessly without breaking `Layout.kt` serialization — and remove the bare top text-label switcher.
- [ ] Drawer search defers focus loss until navigation commits and gates row taps on `results.query == ui.query`; `WidgetHost.kt` checks directional scroll capability beyond `AbsListView`; Fold unfold preserves active page and scroll position; empty-home double-tap (`HomeScreen.kt:556`) no longer triggers QuickSend while intentional Assistant / Home-press-at-rest entry remains available.
- [ ] `docs/v2-product-engineering-spec.md`, `AGENTS.md`, and `android/homecore/STATES.md` reflect the two left pages and capture trigger; lab gesture scripts (`scripts/lab/run.mjs`), unit tests (`:homecore:allTests`, `:app:testDebugUnitTest`, `:app:testReleaseUnitTest`), `android/mac-build.sh`, and `T3_Phone_API35` emulator checks confirm drawer swipes, `Agent ↔ My Day ↔ Home` swipes, and cancel snap-back.

## Scope

In: `android/homecore/src/commonMain/kotlin/com/spadaval/lor/home/{Motion.kt,Follow.kt,LauncherPages.kt,HomeScreen.kt,DrawerScreen.kt,Drawer.kt,TabBar.kt,Popover.kt}`, `android/app/src/main/java/com/spadaval/lor/home/{HomeActivity.kt,WidgetHost.kt}`, `docs/v2-product-engineering-spec.md`, `AGENTS.md`, `android/homecore/STATES.md`, `scripts/lab/`, tests.
Out: Icon drag-and-drop & Home overview (`lor-znz1`), Agent/My Day content separation (`lor-r36x`).
