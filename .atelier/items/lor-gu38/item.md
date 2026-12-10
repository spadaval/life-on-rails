---
schema: atelier.item
schema_version: 3
id: lor-gu38
title: 'Phase A: Modernize Android visual kit (rounded surfaces, tone separation, 15sp body, 48dp targets)'
status: building
mission: lor-gu0r
labels:
- android
- redesign
- phase-a
priority: high
blocked_by:
- lor-dpil
implementers:
- thread:delegated-task:command%3Amcp%3Aeef553fe-4c1f-4028-be79-3f43877db76f%3Adelegate-task%3Aaa7cf454-5022-48f1-94b0-642e37a2a6ec
ready: null
trivial: null
caused_by: null
created_at: 2026-12-10T07:38:51.033562876Z
---

## Goal

Modernize the Android and `homecore` visual kit while keeping the dark charcoal + warm amber identity: retire `RoundedCornerShape(0.dp)`, harsh `CutCornerShape` chamfers, and all interactive `RectangleShape` overrides (keeping intentional `DESIGN.md` squares such as data marks, shadow shapes, and the T3 page dot), replace 1dp border box soup with tone-separated rounded cards, raise panel body text (currently 12–13.5sp) to **15sp**, enforce 48dp touch targets, give errors a distinct muted-red container, and constrain standalone app width on the Fold inner screen.

## Done when

- [ ] `Look.kt` replaces `RoundedCornerShape(0.dp)` with a cohesive radius scale (`8.dp` buttons/inputs/chips, `12.dp` cards/popovers, `16.dp` sheets, `999.dp` pills), replaces harsh `CutCornerShape` chamfers with rounded surfaces, and removes interactive `RectangleShape` overrides across `android/homecore/` and `android/app/` (preserving intentional `DESIGN.md` squares: data marks, shadow shapes, T3 page dot).
- [ ] `Kit.kt`, `Palette.kt`, and `Common.kt` separate panels by surface tone (`Background` → `Surface` → `Raised`) rather than 1dp borders everywhere, restrict framed amber accents to focal live items, give `errorContainer` a distinct muted-red tone, raise panel body text to **15sp**, and enforce `>= 48.dp` touch targets on interactive buttons/tabs.
- [ ] Standalone app screens constrain content width (`widthIn(max = 600.dp)` centered) so inputs and rows do not stretch full-bleed across the Fold inner screen.
- [ ] `DESIGN.md` and `android/homecore/STATES.md` reflect the updated mobile visual tokens; unit tests (`:homecore:allTests`, `:app:testDebugUnitTest`, `:app:testReleaseUnitTest`), `android/mac-build.sh`, and browser lab / `T3_Phone_API35` emulator screenshots confirm the refreshed look.

## Scope

In: `android/homecore/src/commonMain/kotlin/com/spadaval/lor/ui/{Look.kt,Kit.kt,Palette.kt,Common.kt,Press.kt}`, `RectangleShape` cleanups across `android/app/` and `android/homecore/`, `DESIGN.md`, `android/homecore/STATES.md`, tests.
Out: Gesture physics (`lor-3lm3`), Home drag/widgets (`lor-znz1`), Agent/LoR IA (`lor-r36x`), Settings/Timer restructure (`lor-q5rj`).
