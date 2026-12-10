---
schema: atelier.mission
schema_version: 3
id: lor-gu0r
title: 'Android & Launcher redesign: modern kit, fluid gestures, home editing, disjoint Agent/My Day, pure Settings & Timer widget'
status: open
labels: []
lead: null
planners:
- mcp:launch:783e96e0438d0eab5d2f8dd6a76a619d0699c7dd5d338c2c4d969e81375e5623
created_at: 2026-12-10T07:38:42.258670300Z
---

## Why

Started from Sumeet's real-device Fold feedback on 2026-12-09 after installing the `lor-5soc` unified Android build, verified by three independent cross-model audits (Claude Fable 5.2, Codex Astra 6.2, Gemini 4 Neon). Every one of his 13 complaints was confirmed in the code: icon dragging and home editing/widgets were deleted without replacement in `8d0d00c0`, app categories were stripped in `930520d1`, horizontal swipes are missing in the drawer and Agent/LoR, gesture commit thresholds are too heavy (`30%` width / `800 dp/s`), `Agent` and `LoR` duplicate the same sections, `Settings` and `Sensors` are split and unstyled, `Timer` is a wall of `AssistChip`s, permissions show enabled and denied simultaneously, empty/error states spam every section instead of one full-page gate, Quick Capture is duplicated and accidentally triggered by double-tap, and 40 `RectangleShape` overrides make the UI look harshly boxy.

## Outcome

A cohesive, responsive, modern Android launcher and standalone Settings app on Sumeet's Fold:
- **Modernized visual system:** Keeps the dark charcoal + warm amber palette, retires `0.dp` square boxes and 40 `RectangleShape` overrides in favor of `8–16dp` rounded surfaces, tone-separated cards, 15sp body text, and 48dp touch targets.
- **Fluid gestures & distinct pages:** Responsive horizontal/vertical physics, swipeable App Drawer tabs, and two distinct swipeable pages left of Home (`Home ← My Day ← Agent`) with zero duplicate sections.
- **Real on-device Home editing:** Icon drag-and-drop (reorder, cross-page, folder drop, remove, Undo), zoomed-out Home overview with Widgets / Wallpaper / Home settings (Lock home moved to Settings), and auto-populated Drawer app categories.
- **Calm, truthful states & one Quick Capture:** Full-page unauthenticated/disconnected gate (zero per-section spam) and one unified, plainly phrased Quick Capture bottom sheet with no accidental double-tap trigger.
- **Pure Settings app + Timer Home widget:** Standalone LoR app becomes a clean, indexed Settings app (folding Sensors & truthful Android Permissions inside), while Timer moves out to a clean Home widget (plus Quick Settings tile + My Day card).

## Success criteria

- All 13 items from Sumeet's 2026-12-09 Fold review are resolved and verified in unit tests (`:homecore:allTests`, `:app:testDebugUnitTest`, `:app:testReleaseUnitTest`), MacBook APK build (`assembleDebug`), and Fold/emulator checks.
- No `RoundedCornerShape(0.dp)` or `RectangleShape` overrides remain in `Look.kt`/`Kit.kt` or app/launcher components.
- Icon drag-and-drop, zoomed-out overview with widget picker, drawer horizontal category swipes, and `Home ← My Day ← Agent` horizontal swipes all work cleanly with zero accidental shade pulls or canceled-swipe commits.
- Standalone `MainActivity` is a pure Settings app (no `Sensors` or `Timer` tabs); Timer runs as a Home widget and Quick Settings tile.
- Android builds preferentially run on `mac` (falling back to `boat` only if `mac` is unavailable).

## Scope

In: `android/app/`, `android/homecore/`, `DESIGN.md` (where visual rules are refined), Android/homecore unit & Robolectric tests, and `scripts/lab/` fixtures if affected.
Out: Web dashboard (`src/routes/`), Postgres schema, server APIs (unless a tiny typed error status is needed), and TRMNL X wall display.

## Authority

- Settled human calls (2026-12-10):
  1. Keep the dark charcoal + warm amber visual style, modernized with rounded surfaces, tone separation, 15sp body text, and 48dp touch targets.
  2. Standalone LoR app becomes a **pure Settings app**; **Timer** moves out to a **Home widget** (plus Quick Settings tile / My Day).
  3. **Two distinct swipeable pages** left of Home (`Home ← My Day ← Agent`) with disjoint content.
- Build host preference: run Android Gradle builds on `mac` first (`supadava-m-546y.tail47515a.ts.net`), with `boat` as fallback.
- Real Fold install happens only when Sumeet asks.

## Result
