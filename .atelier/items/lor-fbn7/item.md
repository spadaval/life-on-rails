---
schema: atelier.item
schema_version: 3
id: lor-fbn7
title: 'Phase E: Real-Fold install and live verification of all 13 redesign items'
status: open
mission: lor-gu0r
labels:
- android
- redesign
- needs-human
priority: high
blocked_by:
- lor-q5rj
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-10T07:43:42.495397081Z
---

## Goal

Install the redesigned unified Android APK on Sumeet's real Samsung Fold (only when he gives the go-ahead) and verify all 13 complaints from his 2026-12-09 review plus Fold cover/inner transitions live on hardware.

## Done when

- [ ] Final APK is built via `android/mac-build.sh` and installed on Sumeet's Fold via wireless `adb` once he asks.
- [ ] Sumeet confirms on his Fold that all 13 complaints (permissions, full-page auth/error gates, icon dragging, drawer categories, pure Settings, Sensors folded in, Timer widget + tile, disjoint Agent & My Day, horizontal swipes in drawer & Agent/My Day, zoomed-out overview with Widgets, clean Quick Capture, modernized rounded visual kit, and light gesture weights) feel right.

## Scope

In: Real-Fold APK install and human sign-off.
Out: Code changes (covered by `lor-dpil` through `lor-q5rj`).
