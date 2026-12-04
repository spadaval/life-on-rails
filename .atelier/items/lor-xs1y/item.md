---
schema: atelier.item
schema_version: 3
id: lor-xs1y
title: 'Phase 1d: Prune 4 rejected lor-2803 concepts, 2D sparse grid, Minimap, and Edit mode while slimming homecore lab'
status: approved
mission: lor-5soc
labels:
- reset
- phase-1
- launcher
priority: high
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3Aaeb2e6fe-a0d4-41ca-aa6e-194d70fae534
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.656087596Z
---

## Goal

Prune over-engineered layout and design-lab machinery settled in `docs/shaping/lor-reset.md`: remove the 4 rejected `lor-2803` concepts, the 2D sparse wrapping grid, Minimap, and Edit mode, leaving a clean 3-surface launcher (Agent/LoR left, Home pages center, Drawer up) while keeping and slimming the `android/homecore` browser lab, and retire all conflicting Atelier missions and items so no thread rebuilds deleted features.

## Done when

- [x] The 4 rejected `lor-2803` concepts (`prototype/dashboard/`, `docs/design/lab/compare/`, and concept-switcher / `KitSheet` concept prototypes in `android/homecore`) are removed, and `scripts/lab/publish.sh`, `AGENTS.md`, and `android/homecore/STATES.md` no longer reference deleted sources.
- [x] `Minimap.kt`, `HomeEdit.kt`, `WidgetEdit.kt`, and 2D sparse wrapping grid machinery are removed from `android/homecore` and `android/app`, simplifying home navigation to a 3-surface launcher (Agent/LoR left, Home pages center, App Drawer up).
- [x] `android/homecore` browser lab (`android/web-dev.sh`, WasmJs target, `:homecore:wasmJsNodeTest`) remains functional and slimmed down (with tuned Gradle/Kotlin dev heap settings in `android/gradle.properties` where appropriate).
- [x] The Report hands the mission lead the following records for retirement on a separate backlog branch: missions `lor-ncpw` (with its items `lor-dkut`, `lor-kaq8`, `lor-nkm8`, `lor-pmzz`, `lor-u0h7`, `lor-nnn5`), `lor-l9a7` (detaching `lor-gn1w`, `lor-f86f`, and `lor-4lj3` as standalone loose items first since they have no reset counterpart), and `lor-2803` (reconciling `lor-q165`), plus conflicting loose items (`lor-3ilp`, `lor-dx87`, `lor-qsi6`, `lor-92o7`, `lor-4v7x`, `lor-lqj0`, `lor-cpsb`, `lor-c8zb`, `lor-tr2s`, `lor-4rdv`).
- [x] `:homecore:wasmJsNodeTest`, `android/boat-build.sh`, `pnpm typecheck`, and `pnpm test` pass.

## Scope

In: `android/homecore/`, `android/app/src/main/java/com/spadaval/lor/home/`, `android/gradle.properties`, `prototype/dashboard/`, `docs/design/lab/`, `scripts/lab/`, `tests/lab/`, `AGENTS.md`, `android/homecore/STATES.md`, and the handoff for the mission lead’s backlog branch.
Out: Unified Android Settings/Pairing, native capture, swipe-down shade, and Live Update actions (`lor-0mxp`, `lor-b16x`, `lor-kd3j`).

## Report

The launcher opens Agent and LoR to the left of Home, keeps existing stacks as ordered pages, and returns from the drawer to the page that opened it. Existing v1 and v2 layouts still read, including folders and bound widgets. The four concept implementations, comparison site, minimap and layout edit mode are gone.

The local browser dev build used a 1,280 MiB Kotlin heap and peaked at 3,101 MiB in its capped scope. Page swipes, the drawer round trip and changing wallpaper with a folder open passed against the running lab. The debug APK opened the demo Home fixture on the boat emulator and exposed its app and folder tiles. The device hub failed to capture a screenshot on both attempts.

`pnpm typecheck` and all 237 Vitest tests passed. The capped Node run passed 237 tests. The full boat build produced the debug APK and production browser bundle, with 131 debug tests, 131 release tests, 239 Android host tests and 237 Node tests passing. Boat retains its 3 GiB Kotlin heap because the Wasm linker exhausted a trial 2 GiB heap.

The mission lead owns the backlog branch. Retire `lor-ncpw`, `lor-l9a7`, `lor-2803` and the conflicting loose items listed above. Detach the three standalone items and reconcile `lor-q165` before retirement.

### Arrangement removed with Edit mode and Minimap
With `HomeEdit.kt`, `WidgetEdit.kt`, `Drag.kt`, and `Minimap.kt` removed, the phone still supports adding an app to home, removing/hiding an app, adding apps to an existing folder with `+`, renaming a folder, setting its cover, and locking home. Reordering apps, moving an app across pages, creating a new folder, adding/removing/resizing/reconfiguring a widget, and adding a page other than by filling the last one are no longer available on-device and require editing `layout.json`.

### Responses

1-k3t9.1: fixed in 73878097
1-k3t9.2: fixed in 73878097
1-k3t9.3: fixed in 73878097
1-k3t9.4: fixed in 73878097
