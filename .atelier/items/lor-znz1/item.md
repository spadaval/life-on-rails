---
schema: atelier.item
schema_version: 3
id: lor-znz1
title: 'Phase C: Restore Home icon drag-and-drop, zoomed-out overview with Widgets, and auto Drawer categories'
status: building
mission: lor-gu0r
labels:
- android
- redesign
- phase-c
priority: high
blocked_by:
- lor-3lm3
implementers:
- thread:delegated-task:command%3Amcp%3Aeef553fe-4c1f-4028-be79-3f43877db76f%3Adelegate-task%3Ae19259d5-b952-413b-bd3c-4dda58299cc6
ready: null
trivial: null
caused_by: null
created_at: 2026-12-10T07:38:51.150171586Z
---

## Goal

Restore real on-device Home editing and automatic Drawer categories: single-owner icon drag-and-drop (reorder, cross-page move, folder drop, remove, Undo), a zoomed-out Home overview on empty-space long-press with Widgets, Wallpaper, and Home settings (moving Lock home into Settings), working Widget picker/bind/configure/resize/remove via `WidgetHost`, and smart default App Categories in the Drawer respecting `Layout.kt`'s tab ordering (`Quick dial` first, categories in the middle, `All` last).

## Done when

- [ ] Holding a Home icon reserves that pointer sequence: stationary release keeps the icon's context menu open, while moving past touch slop closes the menu, lifts a drag preview, suppresses screen paging, supports same-page reorder, edge-dwell cross-page movement, folder creation/drop, and removal, and commits one serialized `LayoutStore` edit with Undo.
- [ ] Long-pressing empty Home space zooms out to a Home overview with a clean bottom action bar (**Widgets**, **Wallpaper**, **Home settings**), replacing the 3-item `AppMenu` popup; **Lock home** is moved out of the hold menu into Launcher Settings.
- [ ] **Widgets** opens a picker wired to `WidgetHost` supporting bind, configure, resize, and remove, persisting a widget block only after setup succeeds and releasing its allocated appWidgetId on cancel.
- [ ] App Drawer preserves `Layout.kt` tab ordering (**Quick dial first**, category tabs in the middle, **All last**) and auto-populates smart default category tabs from Android `ApplicationInfo.category` + fallback buckets whenever `drawer.tabs` holds only the bare `Quick dial` + `All` defaults (so existing Fold layouts without custom tabs get categories immediately), while preserving user tab customization.
- [ ] `docs/v2-product-engineering-spec.md` and `android/homecore/STATES.md` document the overview, widget picker, and default categories; unit tests (`:homecore:allTests`, `:app:testDebugUnitTest`, `:app:testReleaseUnitTest`), lab gesture scripts, `android/mac-build.sh`, and `T3_Phone_API35` emulator checks verify drag-reorder + Undo, overview + widget picker, and category tabs.

## Scope

In: `android/homecore/src/commonMain/kotlin/com/spadaval/lor/home/{HomeScreen.kt,Layout.kt,AppMenu.kt,Popover.kt,Widgets.kt,Drawer.kt,HomeSettings.kt}`, new clean drag/overview/widget-picker files in `homecore`/`app`, `android/app/src/main/java/com/spadaval/lor/home/{HomeActivity.kt,HomeModel.kt,LayoutStore.kt,WidgetHost.kt,LauncherApp.kt}`, `docs/v2-product-engineering-spec.md`, `android/homecore/STATES.md`, `scripts/lab/`, tests.
Out: Agent/My Day content (`lor-r36x`), standalone Settings app restructure & Timer widget (`lor-q5rj`).
