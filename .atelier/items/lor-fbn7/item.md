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

- [x] Final APK is built via `android/mac-build.sh` and installed on Sumeet's Fold via wireless `adb` once he asks.
- [ ] Sumeet confirms on his Fold that all 13 complaints (permissions, full-page auth/error gates, icon dragging, drawer categories, pure Settings, Sensors folded in, Timer widget + tile, disjoint Agent & My Day, horizontal swipes in drawer & Agent/My Day, zoomed-out overview with Widgets, clean Quick Capture, modernized rounded visual kit, and light gesture weights) feel right.

- [ ] He confirms the two checks left from the earlier cutover (lor-ancv): a swipe down on Home opens the notification shade, and a T3 Live Update that waits for approval offers Review in T3 and Deny, and both work.
- [ ] He confirms the Agent and My Day pages are easy to read on the inner screen, which settles his 2026-11-10 complaint (lor-hybv) that the panels were walls of text drawn as two halves.

## Scope

In: Real-Fold APK install and Sumeet's walkthrough. The redesign went onto the Fold on 2026-12-10, with newer builds on 2026-12-12 and 2026-12-18.
Out: Code changes (covered by `lor-dpil` through `lor-q5rj`).
