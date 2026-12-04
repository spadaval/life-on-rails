---
schema: atelier.item
schema_version: 3
id: lor-xs1y
title: 'Phase 1d: Prune 4 rejected lor-2803 concepts, 2D sparse grid, Minimap, and Edit mode while slimming homecore lab'
status: open
mission: lor-5soc
labels:
- reset
- phase-1
- launcher
priority: high
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.656087596Z
---

## Goal

Prune over-engineered layout and design-lab machinery settled in `docs/shaping/lor-reset.md`: remove the 4 rejected `lor-2803` concepts, the 2D sparse wrapping grid, Minimap, and Edit mode, leaving a clean 3-surface launcher (Agent/LoR left, Home pages center, Drawer up) while keeping and slimming the `android/homecore` browser lab.

## Done when

- [ ] The 4 rejected `lor-2803` concepts (`prototype/dashboard/`, `docs/design/lab/compare/`, and concept-switcher / `KitSheet` concept prototypes in `android/homecore`) are removed, and `scripts/lab/publish.sh` no longer references deleted sources.
- [ ] `Minimap.kt`, `HomeEdit.kt`, `WidgetEdit.kt`, and 2D sparse wrapping grid machinery are removed from `android/homecore` and `android/app`, simplifying home navigation to a 3-surface launcher (Agent/LoR left, Home pages center, App Drawer up).
- [ ] `android/homecore` browser lab (`android/web-dev.sh`, WasmJs target, `:homecore:wasmJsNodeTest`) remains functional and slimmed down (with tuned Gradle/Kotlin dev heap settings in `android/gradle.properties` where appropriate).
- [ ] `:homecore:wasmJsNodeTest`, `android/boat-build.sh`, `pnpm typecheck`, and `pnpm test` pass.

## Scope

In: `android/homecore/`, `android/app/src/main/java/com/spadaval/lor/home/`, `android/gradle.properties`, `prototype/dashboard/`, `docs/design/lab/`, `scripts/lab/`, `tests/lab/`.
Out: Unified Android Settings/Pairing, native capture, swipe-down shade, and Live Update actions (handled in Phase 3 item `lor-0mxp`).
