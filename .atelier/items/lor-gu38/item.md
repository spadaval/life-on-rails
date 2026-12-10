---
schema: atelier.item
schema_version: 3
id: lor-gu38
title: 'Phase A: Modernize Android visual kit (rounded surfaces, tone separation, 15sp body, 48dp targets)'
status: open
mission: lor-gu0r
labels:
- android
- redesign
- phase-a
priority: high
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-10T07:38:51.033562876Z
---

## Goal

Modernize the Android and `homecore` visual kit while keeping the dark charcoal + warm amber identity: retire `RoundedCornerShape(0.dp)` and all explicit `RectangleShape` overrides, replace 1dp border box soup with tone-separated rounded cards, raise body text to 14–15sp, enforce 48dp touch targets, give errors a distinct muted-red container, and constrain standalone app width on the Fold inner screen.

## Done when

- [ ] `Look.kt` replaces `RoundedCornerShape(0.dp)` with a cohesive radius scale (`8.dp` buttons/inputs/chips, `12.dp` cards/popovers, `16.dp` sheets, `999.dp` pills) and removes all explicit `RectangleShape` overrides across `android/homecore/` and `android/app/`.
- [ ] `Kit.kt`, `Palette.kt`, and `Common.kt` separate panels by surface tone (`Background` → `Surface` → `Raised`) rather than 1dp borders everywhere, restrict framed amber accents to focal live items, give `errorContainer` a distinct muted-red tone, raise body text to `14–15.sp`, and enforce `>= 48.dp` touch targets on interactive buttons/tabs.
- [ ] Standalone app screens constrain content width (`widthIn(max = 600.dp)` centered) so inputs and rows do not stretch full-bleed across the Fold inner screen.
- [ ] `DESIGN.md` reflects the updated mobile radius/tone/body-size choices where needed, and Android + `homecore` unit tests and `assembleDebug` (built on `mac`, or `boat` fallback) pass cleanly.

## Scope

In: `android/homecore/src/commonMain/kotlin/com/spadaval/lor/ui/{Look.kt,Kit.kt,Palette.kt,Common.kt,Press.kt}`, `RectangleShape` cleanups across `android/app/` and `android/homecore/`, `DESIGN.md`, tests.
Out: Gesture physics (`lor-3lm3`), Home drag/widgets (`lor-znz1`), Agent/LoR IA (`lor-r36x`), Settings/Timer restructure (`lor-q5rj`).
