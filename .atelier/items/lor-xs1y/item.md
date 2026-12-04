---
schema: atelier.item
schema_version: 3
id: lor-xs1y
title: 'Phase 1d: Prune 4 rejected lor-2803 concepts, 2D sparse grid, Minimap, and Edit mode while slimming homecore lab'
status: building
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

- [ ] The 4 rejected `lor-2803` concepts (`prototype/dashboard/`, `docs/design/lab/compare/`, and concept-switcher / `KitSheet` concept prototypes in `android/homecore`) are removed, and `scripts/lab/publish.sh`, `AGENTS.md`, and `android/homecore/STATES.md` no longer reference deleted sources.
- [ ] `Minimap.kt`, `HomeEdit.kt`, `WidgetEdit.kt`, and 2D sparse wrapping grid machinery are removed from `android/homecore` and `android/app`, simplifying home navigation to a 3-surface launcher (Agent/LoR left, Home pages center, App Drawer up).
- [ ] `android/homecore` browser lab (`android/web-dev.sh`, WasmJs target, `:homecore:wasmJsNodeTest`) remains functional and slimmed down (with tuned Gradle/Kotlin dev heap settings in `android/gradle.properties` where appropriate).
- [ ] Superseded Atelier records are retired on a backlog branch: missions `lor-ncpw` (with its items `lor-dkut`, `lor-kaq8`, `lor-nkm8`, `lor-pmzz`, `lor-u0h7`, `lor-nnn5`), `lor-l9a7` (detaching `lor-gn1w`, `lor-f86f`, and `lor-4lj3` as standalone loose items first since they have no reset counterpart), and `lor-2803` (reconciling `lor-q165`), plus conflicting loose items (`lor-3ilp`, `lor-dx87`, `lor-qsi6`, `lor-92o7`, `lor-4v7x`, `lor-lqj0`, `lor-cpsb`, `lor-c8zb`, `lor-tr2s`, `lor-4rdv`).
- [ ] `:homecore:wasmJsNodeTest`, `android/boat-build.sh`, `pnpm typecheck`, and `pnpm test` pass.

## Scope

In: `android/homecore/`, `android/app/src/main/java/com/spadaval/lor/home/`, `android/gradle.properties`, `prototype/dashboard/`, `docs/design/lab/`, `scripts/lab/`, `tests/lab/`, `AGENTS.md`, `android/homecore/STATES.md`, and the backlog branch retiring conflicting Atelier records.
Out: Unified Android Settings/Pairing, native capture, swipe-down shade, and Live Update actions (`lor-0mxp`, `lor-b16x`, `lor-kd3j`).
