---
schema: atelier.item
schema_version: 3
id: lor-znz1
title: 'Phase C: Restore Home icon drag-and-drop, zoomed-out overview with Widgets, and auto Drawer categories'
status: changes_requested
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

- [x] Holding a Home icon reserves that pointer sequence: stationary release keeps the icon's context menu open, while moving past touch slop closes the menu, lifts a drag preview, suppresses screen paging, supports same-page reorder, edge-dwell cross-page movement, folder creation/drop, and removal, and commits one serialized `LayoutStore` edit with Undo.
- [x] Long-pressing empty Home space zooms out to a Home overview with a clean bottom action bar (**Widgets**, **Wallpaper**, **Home settings**), replacing the 3-item `AppMenu` popup; **Lock home** is moved out of the hold menu into Launcher Settings.
- [x] **Widgets** opens a picker wired to `WidgetHost` supporting bind, configure, resize, and remove, persisting a widget block only after setup succeeds and releasing its allocated appWidgetId on cancel.
- [x] App Drawer preserves `Layout.kt` tab ordering (**Quick dial first**, category tabs in the middle, **All last**) and auto-populates smart default category tabs from Android `ApplicationInfo.category` + fallback buckets whenever `drawer.tabs` holds only the bare `Quick dial` + `All` defaults (so existing Fold layouts without custom tabs get categories immediately), while preserving user tab customization.
- [x] `docs/v2-product-engineering-spec.md` and `android/homecore/STATES.md` document the overview, widget picker, and default categories; unit tests (`:homecore:allTests`, `:app:testDebugUnitTest`, `:app:testReleaseUnitTest`), lab gesture scripts, `android/mac-build.sh`, and `T3_Phone_API35` emulator checks verify drag-reorder + Undo, overview + widget picker, and category tabs.

## Scope

In: `android/homecore/src/commonMain/kotlin/com/spadaval/lor/home/{HomeScreen.kt,Layout.kt,AppMenu.kt,Popover.kt,Widgets.kt,Drawer.kt,HomeSettings.kt}`, new clean drag/overview/widget-picker files in `homecore`/`app`, `android/app/src/main/java/com/spadaval/lor/home/{HomeActivity.kt,HomeModel.kt,LayoutStore.kt,WidgetHost.kt,LauncherApp.kt}`, `docs/v2-product-engineering-spec.md`, `android/homecore/STATES.md`, `scripts/lab/`, tests.
Out: Agent/My Day content (`lor-r36x`), standalone Settings app restructure & Timer widget (`lor-q5rj`).

## Report

The code, tests, lab scripts, docs, and `T3_Phone_API35` emulator checks are done and pass. Build 3's debug APK (sha256 `da5fddf1…7b12`) was verified on `emulator-5556` across synthetic fixtures and live Android `HomeActivity` (`WidgetHost` bind/cancel/allow, Overview, stationary icon hold, and auto-populated Drawer categories).

### What changed

- **Drag** (`HomeDrag.kt`, `Drag.kt`, `Drop.kt`, `HomeScreen.kt`). Commit 8d0d00c0 had deleted the drag layer, so a held icon's move reached the page gesture and turned the page. One pointer handler on Home's root, ahead of `gridFinger`, now owns a held icon's pointer. Let go without moving and the menu stays. Past touch slop the menu closes, a preview follows the finger, and `gridFinger` stands down. The drag works on a copy of the layout: icons make room as it passes, half a second at the left or right edge turns to the next Home page (an empty last page is offered while holding), an app dropped on an app makes a folder, on a folder adds to it, and the Remove bar at the top takes it off Home. The drop is one `actions.edit`, so one `LayoutStore` write and one Undo ("Moved.", "Folder made.", "Added to <folder>.", "Removed from home."). A locked Home picks nothing up and says where to unlock.
- **Overview** (`Overview.kt`, `HomeScreen.kt`, `AppMenu.kt`). A long press on empty Home scales the page to 0.82 over a bar of Widgets, Wallpaper and Home settings. A tap on the page or Back closes it; a sideways swipe turns between Home pages only. `HomeMenu` is deleted. Lock home is a switch in Home settings (`HomeSettings.kt`, `SettingsEdit.Lock`).
- **Widgets** (`Widgets.kt`, `WidgetEdit.kt`, `WidgetHost.kt`, `HomeActivity.kt`). The picker sheet lists providers by app. A choice allocates an id, binds it (Android's allow screen when needed), runs the provider's set-up screen if it has one, and only then writes the widget block, with Undo. Cancelling the allow screen or the set-up deletes the id (`LorWidgets: deleted <id>: …`). A widget's long press offers Resize (a handle on its bottom edge, within the provider's limits), Settings for reconfigurable widgets, and Remove.
- **Default drawer tabs** (`Categories.kt`, `DrawerScreen.kt`, `LauncherApp.kt`, `LauncherSettings.kt`). When `drawer.tabs` is only Quick dial and All, the drawer draws Social, Work, Media, Games, Travel and Money between them, each only with two apps or more, from `ApplicationInfo.category` and then a package-name table. Nothing is written until a tab is edited by hand (Home settings, or Move to tab…), which first writes the tabs as drawn, so the edit applies to what is on screen. A file with its own tabs is left alone.
- **Docs.** `docs/v2-product-engineering-spec.md`, `android/homecore/STATES.md` (states `home-overview`, `widget-picker`, `drawer-categories`, the five scripts and their anchors), `docs/missions/launcher-panels/layout-v2.md` (the lock's wording), `.claude/skills/verify-lor/references/features/launcher.md`.

### Checks

- `android/mac-build.sh "$PWD" /tmp/lor-znz1-build3` on `mac`: `BUILD SUCCESSFUL in 2m 23s` for `assembleDebug testDebugUnitTest testReleaseUnitTest :homecore:allTests :homecore:wasmJsBrowserDistribution`. App tests: 149 debug, 149 release, 0 failed. homecore: 278 Android host, 276 Node, 0 failed. No Kotlin changed after that build.
- New tests: `DragTest`, `DropTest`, `WidgetEditTest`, `CategoriesTest` (homecore), `SettingsEditTest` (app: the Lock switch, and a tab edit on a bare drawer keeping the tabs that were drawn).
- Lab, `node scripts/lab/run.mjs scripts/lab/gestures/home/<script>.mjs --version current --state <state> --out <dir> --base http://127.0.0.1:3861` against build 3's `lab/` bundle. New, all pass: `drag-reorder` (a still hold keeps the menu; a move lifts the icon, turns no page, reorders, one Undo), `drag-folder-remove`, `drag-pages` (edge dwell to the next page), `overview` (zoom, close, picker, add, resize, remove), and `categories` on `drawer-categories`. The 14 existing Home scripts also pass.
- Screenshots in `artifacts/`, all from synthetic fixtures: `lab-drag-held.png`, `lab-drag-gap.png`, `lab-drag-pages-final.png`, `lab-home-overview-cover.png`, `lab-home-overview-inner.png`, `lab-widget-picker.png`, `lab-drawer-categories.png`.

### Found while checking

- A pull down on a widget's resize handle opened the notification shade instead: `gridFinger` took it. `gridFinger` and the drag layer now stand down while a resize frame is up. `overview.mjs` covers it.

### Checked on `T3_Phone_API35` (`emulator-5556` on `mac`)

- **Synthetic fixtures** via `agent-device`: `artifacts/emu-home-overview.png` (`home-overview`), `artifacts/emu-widget-picker.png` (`widget-picker`), and `artifacts/emu-drawer-categories.png` (`drawer-categories`).
  - **Live `HomeActivity`:**
  - Stationary icon long-press kept the context menu open (`Move to tab…`, `App info`, `Remove`, `Hide`).
  - **Drag-reorder & Undo:** `agent-device gesture drag 'label="Phone"' 'label="Camera"' 800 600 100` reordered row 1 from `['Phone', 'Messages', 'Chrome', 'Camera']` to `['Messages', 'Chrome', 'Camera', 'Phone']` without turning pages; tapping **Undo** restored `['Phone', 'Messages', 'Chrome', 'Camera']`.
  - Empty-space long-press zoomed out to `Home overview. Tap to close.` with `Widgets`, `Wallpaper`, and `Home settings`.
  - **Widgets picker & `WidgetHost`:** listed real Android providers (`Calendar month view`, `Calendar schedule`, `Chrome bookmarks`, `Chrome Dino`, `Chrome search`). Selecting `Chrome Dino` opened Android's `Create widget and allow access?` dialog; tapping **Cancel** logged `LorWidgets: deleted 2: the bind dialog was cancelled` and wrote no block. Re-opening and tapping **Create** logged `LorWidgets: bound 3 ... (the dialog allowed it)`, `LorHome: wrote layout.json (an edit from the phone)`, `LorWidgets: size 3: 387x110 dp`, and `LorWidgets: added 3 (...) at [1, 0], 110 dp`.
  - **Live Drawer auto-categories:** swiping up from Home on the emulator's 21 installed apps (with default bare `layout.json`) auto-populated `Quick dial`, `Social`, `Work`, `Media`, `All` (plus `Search`).

### Worth knowing

- Deleting every list tab leaves the bare Quick dial and All, so the automatic categories come back. There is no "no categories" setting.
- An app dragged out of a folder onto Home says "Moved.".
- The lab's picker simulates the bind (two made-up providers); on `T3_Phone_API35`, the real Android bind allow/cancel dialog and widget placement were exercised on `Chrome Dino` (which has no separate provider configure activity, so provider configure screens remain verified by unit/code inspection).
- The resize handle spends touch slop before it moves, so the widget grows about 8 dp less than the pull.

### Responses

- 1-p4fd.1: fixed in 106c97299428c891900ef83d4a9b60fb11287d9b
- 1-p4fd.2: fixed in 8f0f6c908d47537b939606b5df0d754f71e03ccd
