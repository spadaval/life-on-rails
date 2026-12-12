---
schema: atelier.item
schema_version: 3
id: lor-iwab
title: Let the owner arrange My Day and pin goals and habits on Home and across the Fold
status: in_review
mission: lor-c0o2
labels: []
priority: medium
blocked_by:
- lor-4s3y
implementers:
- thread:delegated-task:command%3Amcp%3A48fe43e2-ce06-4398-9411-8156b3f9c9aa%3Adelegate-task%3Ad6a3d76a-142b-49bf-b625-e99864d6db22
ready: null
trivial: null
caused_by: null
created_at: 2026-12-12T18:47:38.719414188Z
---

## Goal

Put chosen goals and habits within reach even when they fall outside the default top three.

## Done when

- [x] The owner can reorder and hide optional My Day sections, pin goals and habits and add configurable Home blocks with timing and logging actions. Choices survive reload and stale ids.
- [x] On the inner screen a list and its selected detail coexist. The cover keeps the selection through a fold. Check the emulator and shared lab including large text, empty and offline states.

## Scope

Launcher layout, settings, My Day, Home blocks and adaptive app detail in shared Kotlin. Use the existing launcher settings, overview and widget picker. Preserve layouts and gestures. Check overlap with lor-2fkr, lor-znfb and lor-4h34 before starting.

## Report

A goal or habit outside LoR's default top three can now be kept in reach: pinned to My Day ahead of the top three, or put on a Home page as its own block with Start or Did it. The owner can also reorder and hide My Day's sections. On the Fold's inner screen the app's Goals page shows a chosen goal or habit beside the list, and folding keeps it open.

What changed (commits a4efa59b and 8df2a3dc, all in shared Kotlin unless named):

- `layout.json` gains an optional `my_day` object (`order`, `hidden`, `goals`, `habits`), parsed strictly with errors that name the place (`home/MyDay.kt`, `home/Layout.kt`). Sections the file does not name keep their default place, so new sections appear without a migration. Needs you cannot be hidden. At most 12 pins of a kind. `docs/missions/launcher-panels/layout-v2.md` and the spec describe it.
- Home stacks take `goal` and `habit` blocks by id (`StackBlock.Goal`, `StackBlock.Habit`). The widget picker lists LoR's active goals and habits; a block shows the goal's week with Start or the habit's 28 days with Did it, and a long press removes it. A block whose id LoR no longer lists says so and offers Remove.
- Settings gains a My Day page (Launcher group): Up, Down, Hide or Show per section, Default order, Unpin all, each with Undo. The index row reads "Default order" or "Your order · 1 hidden · 1 pinned".
- My Day draws sections in the owner's order. Pins come first in Goals and Habits, marked "Pinned"; a stale pin is skipped. On the inner screen a section that ends up alone in its run takes the full width.
- The app's Goals page: tap a goal or habit to open its four weeks and "Pin to My Day". Narrow screens open it in place, the inner screen shows it beside the list. The choice survives a fold (`rememberSaveable`). Stale pins get a line with "Unpin them".
- Lab fixtures `my-day-arranged`, `home-pins`, `home-pins-offline`, `app-goals-chosen`, `app-goals-empty`, `settings-my-day` (STATES.md), and gesture scripts `scripts/lab/panels/pin.mjs`, `arrange.mjs`, `home-pins.mjs`.

Checks:

- Boat build (the Mac did not answer): assembleDebug, app unit tests debug and release (332, 0 failures, including the new `SettingsEditTest.myDaysArrangementSurvivesAReloadAndALockedHome`), homecore host and wasm tests (656, 0 failures, including `MyDayTest` and `FixtureCatalogueTest`), and the lab bundle. `:homecore:wasmJsNodeTest` passed again here after 8df2a3dc.
- Lab (`/tmp/lor-verify/life-on-rails-lor-iwab/iwab/lab`): every new state on cover and inner, large text (`fontScale` 1.3), empty and offline. The three gesture scripts passed: pin, fold to cover with the detail still open, unfold with it beside the list; arrange sections; remove a stale goal block by long press and add a habit from the picker.
- Emulator, T3_Fold_API35 on boat against the test server (`/tmp/lor-verify/life-on-rails-lor-iwab/iwab/emulator`, 01 to 14): goal detail beside the list on the inner screen, pinned with Undo, still open after folding to the cover and after unfolding; the pin survives an app restart; Settings My Day moves and hides with Undo; widget picker adds a goal block to Home and its Start runs a timer; My Day on the launcher shows the arranged order and the pin on inner and cover. The timer started in the check was stopped.

Limits:

- The Home lock guards pages and blocks, not `my_day`, so My Day can be arranged on a locked Home. That is on purpose: the lock keeps the home screen from moving by accident, and My Day changes only from Settings or a Pin button.
- Pins are made and removed from the app's Goals page; My Day itself has no pin control beyond the "Arrange My Day" link to Settings.
- The emulator renders in software on boat, and the 602h timer in screenshots 12 to 14 comes from the test server's `LOR_FAKE_NOW` against the emulator's real clock. How this feels on the real Fold stays with lor-znfb.
- No overlap with lor-2fkr (cover panel placement on unfold), lor-znfb (real Fold check) or lor-4h34 (TaskRow agent queue).
