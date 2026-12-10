# Architecture — Mission `lor-gu0r` (Android & Launcher Redesign)

## Dependency & Execution Order

```
lor-dpil (Phase 0: android/mac-build.sh + AGENTS.md)
   │
   ▼
lor-gu38 (Phase A: Modernized Visual Kit)
   │
   ▼
lor-3lm3 (Phase B: Fluid Gestures, Drawer Pager, Two Distinct Left Pages)
   ├──────────────────────────┐
   ▼                          ▼
lor-znz1 (Phase C: Home       lor-r36x (Phase D1: Disjoint Agent/My Day,
  Drag, Overview, Widgets,      Full-Page Auth/Error Gates, Unified Capture)
  Auto Categories)            │
   │                          │
   └────────────┬─────────────┘
                ▼
           lor-q5rj (Phase D2: Pure Settings App + Sensors/Permissions + Timer Widget)
                │
                ▼
           lor-fbn7 (Phase E: Real-Fold Install & Verification, needs-human)
```

## Key Technical Contracts

1. **Build Host (`android/mac-build.sh`):**
   - Builds on `mac` first (`JAVA_HOME=/opt/homebrew/opt/openjdk/libexec/openjdk.jdk/Contents/Home`, `ANDROID_HOME=/opt/homebrew/share/android-commandlinetools`), falling back to `android/boat-build.sh` if `mac` is unreachable. Never builds locally on this Linux host.

2. **Shape, Chamfer & Surface Kit (`Look.kt`, `Kit.kt`, `Palette.kt`):**
   - Shape tokens: `small = 8.dp` (buttons, inputs, chips), `medium = 12.dp` (cards, tiles, popovers), `large = 16.dp` (sheets, overview cards), `pill = 999.dp` (badges/segmented chips).
   - Remove `RoundedCornerShape(0.dp)` and interactive `RectangleShape` overrides; **retain** intentional `DESIGN.md` squares (data marks, shadow shapes, T3 page dot) and replace harsh `CutCornerShape` chamfers with clean `12–16.dp` rounded surfaces separated by tone (`Background` → `Surface` → `Raised`) instead of 1dp border box soup.
   - Raise panel body text (currently 12–13.5sp in `Kit.kt`/`LorPanelView.kt`) to **15sp** (`DESIGN.md` body size), enforce `>= 48.dp` touch targets, and give `errorContainer` a distinct muted-red tint.

3. **Pointer Ownership, Paging & Capture Entry (`Motion.kt`, `Follow.kt`, `LauncherPages.kt`):**
   - Starting physics values (tuned & verified via `scripts/lab/run.mjs` gesture scripts + emulator): horizontal commit `min(20% width, 64.dp)` or `>= 350 dp/s` after `16.dp` travel with `1.25×` axis-dominance lock; cancellation snaps back to origin (`cancel()` ≠ `release()`); shade pull requires deliberate downward travel (`>= 36.dp`) on release.
   - Ordered horizontal route: `Agent` (index 0) ↔ `My Day / LoR` (index 1, restoring `Panel.Lor` into `launcherPanels()` so existing `layout.json` files automatically surface both left pages) ↔ `Home pages` (index 2+).
   - Drawer uses a horizontal pager synced with `TabBar` (`48.dp` touch targets).
   - Quick Capture entry from Home: remove accidental empty-home double-tap (`HomeScreen.kt:556`); keep intentional entry via Assistant gesture / Home-press-at-rest (configurable in Launcher Settings) and the clean capture trigger on Agent/My Day.

4. **Home Editing, Widgets & Drawer Categories (`HomeScreen.kt`, `Layout.kt`, `WidgetHost.kt`):**
   - Single pointer owner on Home tiles: long-press reserves pointer; stationary release keeps menu open; movement past slop closes menu and starts drag-and-drop without paging.
   - Empty-space long-press opens zoomed-out Home Overview (`Widgets`, `Wallpaper`, `Home settings`); `Lock home` moves to Launcher Settings.
   - Drawer tab order preserves `Layout.kt` invariants: **Quick dial first**, auto-populated category tabs (`ApplicationInfo.category` buckets) in the middle whenever `drawer.tabs` has only the bare `Quick dial` + `All` defaults, and **All last**.

5. **Disjoint Agent & My Day, Full-Page Gates & `lor-hybv` (`AgentPageView.kt`, `LorPanelView.kt`, `LorClient.kt`):**
   - Typed per-service state: `Unconfigured`, `AuthRequired`, `Offline(cachedAt?)`, `Ready`.
   - Never loaded + error/auth → one full-page gate with CTA (`Open Settings` / `Pair with T3` / `Retry`); stale cache → one quiet top banner.
   - Address `lor-hybv`: scannable cards/spacing instead of walls of text, and cohesive wide layout on Fold inner screen.

6. **Pure Settings App & Timer Home Widget (`AppShell.kt`, `MainActivity.kt`, `SensorsScreen.kt`, `TimerWidget`):**
   - Standalone `MainActivity` is a pure indexed Settings app (`Connections`, `Sensors & Permissions`, `Launcher`, `About`) with `widthIn(max = 600.dp)` / Fold master-detail and `rememberSaveable` + `configChanges`.
   - Truthful per-sensor state (`Off`, `Needs permission`, `Limited`, `Active`); flipping ON immediately requests OS permission (`App info` fallback on permanent denial); `Sync.run()` skips ungranted sensors.
   - Timer is a native `homecore` Home widget block (addable/removable via the Home Overview widget picker) + Quick Settings tile that opens a standalone timer sheet even when no widget is placed on Home + compact card on My Day, preserving **Pause and Resume** on Android and using a searchable vertical intent picker.
