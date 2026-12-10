---
schema: atelier.item
schema_version: 3
id: lor-3lm3
title: 'Phase B: Fluid gestures, drawer horizontal pager, and distinct swipeable My Day & Agent pages'
status: open
mission: lor-gu0r
labels:
- android
- redesign
- phase-b
priority: high
blocked_by:
- lor-gu38
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-10T07:38:51.092257869Z
---

## Goal

Make launcher gestures feel light, predictable, and responsive on the Fold: lower horizontal swipe commit thresholds, fix canceled-swipe and stray shade-pull bugs, add horizontal tab swiping in the App Drawer, wire `Agent` and `My Day (LoR)` as two distinct swipeable pages left of Home (`Home ← My Day ← Agent`), fix drawer search focus/stale-tap bugs, preserve Fold scroll state across width changes, and remove accidental empty-home double-tap and home-press-at-rest QuickSend triggers.

## Done when

- [ ] `Motion.kt` and `Follow.kt` lower horizontal swipe commit thresholds to `min(20% width, 64.dp)` or `>= 350 dp/s` after `16.dp` travel with `1.25×` axis-dominance lock; cancellation snaps back to origin instead of committing navigation; notification shade expansion requires deliberate downward travel (`>= 36.dp`) on release.
- [ ] App Drawer wraps its category views in a `HorizontalPager` synced with `TabBar` (with `>= 48.dp` tab touch targets) so swiping left/right switches drawer tabs smoothly.
- [ ] `LauncherPages.kt` and `HomeScreen.kt` restore `Panel.Lor` (`My Day`) as its own swipeable page between `Agent` and `Home` (`Agent ↔ My Day ↔ Home pages`), removing the bare top text-label switcher and dead `Panel.Lor` code.
- [ ] Drawer search defers focus loss until navigation commits and gates row taps on `results.query == ui.query`; `WidgetHost.kt` checks directional scroll capability beyond `AbsListView`; Fold unfold preserves active page and scroll position; empty-home double-tap (`HomeScreen.kt:556`) and home-press-at-rest (`HomeActivity.kt:159`) no longer trigger QuickSend.
- [ ] Gesture & navigation unit tests (`:homecore:allTests`, `:app:testDebugUnitTest`, `:app:testReleaseUnitTest`) and `assembleDebug` (built on `mac`, or `boat` fallback) pass cleanly.

## Scope

In: `android/homecore/src/commonMain/kotlin/com/spadaval/lor/home/{Motion.kt,Follow.kt,LauncherPages.kt,HomeScreen.kt,DrawerScreen.kt,Drawer.kt,TabBar.kt,Popover.kt}`, `android/app/src/main/java/com/spadaval/lor/home/{HomeActivity.kt,WidgetHost.kt}`, tests.
Out: Icon drag-and-drop & Home overview (`lor-znz1`), Agent/My Day content separation (`lor-r36x`).
