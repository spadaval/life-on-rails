---
schema: atelier.mission
schema_version: 3
id: lor-gu0r
title: 'Android & Launcher redesign: modern kit, fluid gestures, home editing, disjoint Agent/My Day, pure Settings & Timer widget'
status: open
labels: []
lead: mcp:launch:783e96e0438d0eab5d2f8dd6a76a619d0699c7dd5d338c2c4d969e81375e5623
planners:
- mcp:launch:783e96e0438d0eab5d2f8dd6a76a619d0699c7dd5d338c2c4d969e81375e5623
created_at: 2026-12-10T07:38:42.258670300Z
---

## Why

Started from Sumeet's real-device Fold feedback on 2026-12-09 after installing the `lor-5soc` unified Android build, verified by three independent cross-model audits (Claude Fable 5.2, Codex Astra 6.2, Gemini 4 Neon), together with Sumeet's earlier `lor-hybv` panel feedback (walls of text on Agent/LoR; Fold inner screen split into awkward halves). Every one of his 13 complaints was confirmed in the code:

| # | Sumeet's 2026-12-09 Complaint | Owning Item |
|---|---|---|
| 1 | Permissions show as enabled while also saying no permission granted | `lor-q5rj` |
| 2 | Empty/error states are garbage everywhere; need one full-page unauthenticated gate, not per-section complaints | `lor-r36x` |
| 3 | App icon dragging doesn't work — dragging moves the screen instead (regression from `8d0d00c0`) | `lor-znz1` |
| 4 | All app categories are gone (removed in `930520d1`) | `lor-znz1` |
| 5 | LoR Settings menu is a jumbled mess with zero hierarchy or visual design | `lor-q5rj` |
| 6 | Sensors seceded into its own top-level tab instead of living inside Settings | `lor-q5rj` |
| 7 | Timer tab is utter garbage ("marquee tag" `AssistChip` soup) | `lor-q5rj` |
| 8 | Agent and LoR tabs show mostly the same things | `lor-r36x` |
| 9 | Swiping left/right in the app drawer and inside Agent/LoR does nothing | `lor-3lm3` |
| 10 | Long-press hold menu is hot garbage (3 random options, Lock home, no zoom-out, no widgets; regression from `8d0d00c0`) | `lor-znz1` |
| 11 | `Ask an agent` menu is ugly, weirdly phrased, and annoying (especially empty-home double-tap) | `lor-3lm3`, `lor-r36x` |
| 12 | Ultra-square visual language (`0.dp` + 40 `RectangleShape` overrides) is wearing thin and ugly | `lor-gu38` |
| 13 | Gesture weights are all too high — most touch inputs are rejected | `lor-3lm3` |

## Outcome

A cohesive, responsive, modern Android launcher and pure Settings app on Sumeet's Fold:
- **Mac-first Android builds (`lor-dpil`):** `android/mac-build.sh` builds preferentially on `mac` with `boat` fallback, matching `AGENTS.md`.
- **Modernized visual system (`lor-gu38`):** Keeps the dark charcoal + warm amber palette, retires `0.dp` square boxes and interactive `RectangleShape` overrides in favor of `8/12/16dp` rounded surfaces and tone-separated cards (while keeping intentional `DESIGN.md` squares like data marks, shadow shapes, and the T3 page dot), raises panel body text from 12–13.5sp to 15sp, and enforces 48dp touch targets.
- **Fluid gestures & distinct swipeable pages (`lor-3lm3`):** Responsive horizontal/vertical physics verified by lab gesture scripts, swipeable App Drawer tabs, and two distinct swipeable pages left of Home (`Home ← My Day ← Agent`).
- **Real on-device Home editing & auto categories (`lor-znz1`):** Icon drag-and-drop (reorder, cross-page, folder drop, remove, Undo), zoomed-out Home overview with Widgets / Wallpaper / Home settings (Lock home moved to Settings), and smart auto-populated Drawer app categories (Quick dial first, categories in the middle, All last).
- **Calm, truthful states & one Quick Capture (`lor-r36x`):** Disjoint `Agent` and `My Day` content (resolving `lor-hybv`'s walls of text and Fold inner-screen halves), full-page unauthenticated/disconnected gate (zero per-section spam), and one unified, plainly phrased Quick Capture bottom sheet.
- **Pure Settings app + Timer Home widget (`lor-q5rj`):** Standalone LoR app becomes a clean, indexed Settings app (folding Sensors & truthful Android Permissions inside), while Timer moves out to a native Home widget block (plus Quick Settings tile with standalone sheet and Pause/Resume preserved).

## Success criteria

- All 13 items in the table above are resolved and verified via unit tests (`:homecore:allTests`, `:app:testDebugUnitTest`, `:app:testReleaseUnitTest`), browser lab gesture/screenshot checks (`scripts/lab/run.mjs`), `T3_Phone_API35` emulator checks, and real-Fold sign-off (`lor-fbn7`).
- Every updated surface has named fixtures documented in `android/homecore/STATES.md`, and `docs/v2-product-engineering-spec.md`, `DESIGN.md`, and `AGENTS.md` stay in sync with every changed rule.
- Standalone `MainActivity` is a pure Settings app (no `Sensors` or `Timer` tabs); Timer runs as a Home widget block + Quick Settings tile (preserving Pause/Resume even when no widget is placed).

## Scope

In: `android/app/`, `android/homecore/`, `android/mac-build.sh`, `DESIGN.md`, `AGENTS.md`, `docs/v2-product-engineering-spec.md`, `android/homecore/STATES.md`, `scripts/lab/`, and Android/homecore tests.
Out: Web dashboard (`src/routes/`), Postgres schema, server APIs (unless a tiny typed error status is needed), and TRMNL X wall display.

## Authority

- Settled human calls:
  1. **2026-12-05:** Prefer the MacBook host (`mac`) for Android builds, falling back to `boat`.
  2. **2026-12-10:** Keep the dark charcoal + warm amber visual style, modernized with rounded surfaces, tone separation, 15sp body text, and 48dp touch targets.
  3. **2026-12-10:** Make the standalone LoR app a **pure Settings app**; move **Timer** out to a **Home widget** (preserving Quick Settings tile + Pause/Resume).
  4. **2026-12-10:** Use **two distinct swipeable pages** left of Home (`Home ← My Day ← Agent`) with disjoint content.
- Real Fold install (`lor-fbn7`) happens only when Sumeet asks.

## Plan responses

- 1-7997.1: fixed in dc24a4a56bf999c49d1b54449beafee5f1f68d08
- 1-7997.2: fixed in dc24a4a56bf999c49d1b54449beafee5f1f68d08
- 1-7997.3: fixed in dc24a4a56bf999c49d1b54449beafee5f1f68d08
- 1-7997.4: fixed in dc24a4a56bf999c49d1b54449beafee5f1f68d08
- 1-7997.5: fixed in dc24a4a56bf999c49d1b54449beafee5f1f68d08
- 1-7997.6: fixed in dc24a4a56bf999c49d1b54449beafee5f1f68d08
- 1-7997.7: fixed in dc24a4a56bf999c49d1b54449beafee5f1f68d08
- 1-7997.8: fixed in dc24a4a56bf999c49d1b54449beafee5f1f68d08
- 1-7997.9: fixed in dc24a4a56bf999c49d1b54449beafee5f1f68d08
- 1-7997.10: fixed in dc24a4a56bf999c49d1b54449beafee5f1f68d08
- 1-8i83.1: fixed in dc24a4a56bf999c49d1b54449beafee5f1f68d08
- 1-8i83.2: fixed in dc24a4a56bf999c49d1b54449beafee5f1f68d08
- 1-8i83.3: fixed in dc24a4a56bf999c49d1b54449beafee5f1f68d08
- 1-8i83.4: fixed in dc24a4a56bf999c49d1b54449beafee5f1f68d08
- 1-8i83.5: fixed in dc24a4a56bf999c49d1b54449beafee5f1f68d08

## Result
