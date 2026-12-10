# Architecture — Mission `lor-gu0r` (Android & Launcher Redesign)

## Dependency & Execution Order

```
lor-gu38 (Phase A: Visual Kit)
   │
   ▼
lor-3lm3 (Phase B: Gestures, Drawer Pager, Two Distinct Left Pages)
   ├──────────────────────────┐
   ▼                          ▼
lor-znz1 (Phase C: Home       lor-r36x (Phase D1: Disjoint Agent/My Day,
  Drag, Overview, Widgets,      Full-Page Auth/Error Gates, Unified Capture)
  Auto Categories)
   │
   ▼
lor-q5rj (Phase D2: Pure Settings App + Sensors/Permissions + Timer Widget)
```

## Key Technical Contracts

1. **Shape & Surface Kit (`Look.kt`, `Kit.kt`, `Palette.kt`):**
   - Shape tokens: `small = 8.dp` (buttons, inputs, chips), `medium = 12.dp` (cards, tiles, popovers), `large = 16.dp` (sheets, overview cards), `pill = 999.dp` (badges/segmented chips). Zero `RectangleShape` overrides.
   - Surface hierarchy separates sections by tone (`Background` → `Surface` → `Raised`) instead of 1dp borders; distinct muted-red `errorContainer`.
   - Body text `14–15.sp`; interactive touch targets `>= 48.dp`.

2. **Pointer Ownership & Paging (`Motion.kt`, `Follow.kt`, `LauncherPages.kt`):**
   - Horizontal commit: `min(20% width, 64.dp)` or `>= 350 dp/s` after `16.dp` travel with `1.25×` axis-dominance lock.
   - Cancellation in `Follow.kt` always snaps back to origin (`cancel()` ≠ `release()`).
   - Shade pull requires deliberate downward travel (`>= 36.dp`) on release.
   - Ordered horizontal route: `Agent` (index 0) ↔ `My Day / LoR` (index 1) ↔ `Home pages` (index 2+).
   - Drawer uses a `HorizontalPager` synced with its bottom tab bar (`48.dp` touch targets).
   - Single pointer owner on Home tiles: long-press reserves pointer; stationary release keeps menu open; movement past slop closes menu and starts drag-and-drop without paging.

3. **Service Connection & Auth State (`LorClient.kt`, `LorReads.kt`, `AgentModel.kt`):**
   - Typed per-service state: `Unconfigured`, `AuthRequired`, `Offline(cachedAt?)`, `Ready`.
   - Never loaded + error/auth → one full-page gate with primary CTA (`Open Settings` / `Pair with T3` / `Retry`); hide broken sections and capture controls.
   - Loaded + stale refresh error → one quiet top banner with timestamp + `Retry`.

4. **Truthful Permissions (`Sensor.kt`, `SensorsScreen.kt`, `Sync.kt`):**
   - Each sensor derives one displayed state from `(collectionRequested, osGrantLevel)`: `Off`, `Needs permission`, `Limited` (e.g., foreground-only), `Active`.
   - Flipping a sensor ON immediately requests the OS permission (with `ACTION_APPLICATION_DETAILS_SETTINGS` fallback on permanent denial); `Sync.run()` skips ungranted sensors cleanly.

5. **Pure Settings App & Timer Widget:**
   - `MainActivity` renders an indexed Settings home (`Connections`, `Sensors & Permissions`, `Launcher`, `About`) with `widthIn(max = 600.dp)` (or two-pane on Fold inner) and `rememberSaveable` + `configChanges` for fold resilience.
   - Timer lives as a native Home widget block (and Android AppWidget / Quick Settings tile) backed by the existing direct-commit timer API, with a searchable vertical intent picker sheet (zero `AssistChip` soup).
