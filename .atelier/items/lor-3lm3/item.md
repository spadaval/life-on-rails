---
schema: atelier.item
schema_version: 3
id: lor-3lm3
title: 'Phase B: Fluid gestures, drawer horizontal pager, and distinct swipeable My Day & Agent pages'
status: building
mission: lor-gu0r
labels:
- android
- redesign
- phase-b
priority: high
blocked_by:
- lor-gu38
implementers:
- thread:delegated-task:command%3Amcp%3Aeef553fe-4c1f-4028-be79-3f43877db76f%3Adelegate-task%3Af5e801d9-47f3-4c33-8acf-9baef6e7799e
- mcp:launch:783e96e0438d0eab5d2f8dd6a76a619d0699c7dd5d338c2c4d969e81375e5623
ready: null
trivial: null
caused_by: null
created_at: 2026-12-10T07:38:51.092257869Z
---

## Goal

Make launcher gestures feel light, predictable, and responsive on the Fold: tune horizontal/vertical swipe commit physics, fix canceled-swipe and stray shade-pull bugs, add horizontal tab swiping in the App Drawer, wire `Panel.Lor` (`My Day`) into `launcherPanels()` so `Agent` and `My Day` are two distinct swipeable pages left of Home (`Home ← My Day ← Agent`), fix drawer search focus/stale-tap bugs, preserve Fold scroll state across width changes, and remove the accidental empty-home double-tap QuickSend trigger while keeping intentional Home-press / Assistant capture entry.

## Done when

- [x] `Motion.kt` and `Follow.kt` tune horizontal/vertical swipe physics (starting values: `min(20% width, 64.dp)` or `>= 350 dp/s` after `16.dp` travel with `1.25×` axis-dominance lock); cancellation snaps back to origin instead of committing navigation; notification shade expansion requires deliberate downward travel (`>= 36.dp`) on release.
- [x] App Drawer supports smooth horizontal swiping between category tabs synced with `TabBar` (`>= 48.dp` tab touch targets).
- [x] `LauncherPages.kt` and `HomeScreen.kt` wire `Panel.Lor` (`My Day`) into `launcherPanels()` as its own swipeable page between `Agent` and `Home` (`Agent ↔ My Day ↔ Home pages`) — migrating existing `layout.json` files seamlessly without breaking `Layout.kt` serialization — and remove the bare top text-label switcher.
- [x] Drawer search defers focus loss until navigation commits and gates row taps on `results.query == ui.query`; `WidgetHost.kt` checks directional scroll capability beyond `AbsListView`; Fold unfold preserves active page and scroll position; empty-home double-tap (`HomeScreen.kt:556`) no longer triggers QuickSend while intentional Assistant / Home-press-at-rest entry remains available.
- [ ] `docs/v2-product-engineering-spec.md`, `AGENTS.md`, and `android/homecore/STATES.md` reflect the two left pages and capture trigger; lab gesture scripts (`scripts/lab/run.mjs`), unit tests (`:homecore:allTests`, `:app:testDebugUnitTest`, `:app:testReleaseUnitTest`), `android/mac-build.sh`, and `T3_Phone_API35` emulator checks confirm drawer swipes, `Agent ↔ My Day ↔ Home` swipes, and cancel snap-back.

## Scope

In: `android/homecore/src/commonMain/kotlin/com/spadaval/lor/home/{Motion.kt,Follow.kt,LauncherPages.kt,HomeScreen.kt,DrawerScreen.kt,Drawer.kt,TabBar.kt,Popover.kt}`, `android/app/src/main/java/com/spadaval/lor/home/{HomeActivity.kt,WidgetHost.kt}`, `docs/v2-product-engineering-spec.md`, `AGENTS.md`, `android/homecore/STATES.md`, `scripts/lab/`, tests.
Out: Icon drag-and-drop & Home overview (`lor-znz1`), Agent/My Day content separation (`lor-r36x`).

## Report

Code commit `43bdb151`. Four of the five Done when lines are met. The fifth is unticked because one part of it is not done: I could not drive `T3_Phone_API35`. The rest of that line (docs, lab scripts, unit tests, `mac-build.sh`) is done.

### What is not done: the emulator check

`T3_Phone_API35` is booted on the Mac as `emulator-5556`, and this build is installed on it (`node .claude/skills/verify-lor/verify.mjs install --apk /tmp/lor-3lm3-build/outputs/apk/debug/app-debug.apk --serial emulator-5556`, APK sha256 `048d852f…e907d0`, `server_url` `http://10.0.2.2:3857`). Every `agent-device open` on it was refused with `DEVICE_IN_USE`: session `t3-dd2c73097b9a501bc2639ea6`, the mission lead's thread, holds it. I waited 60 s with `--wait` as the error advises and it was still held, so I stopped there and did not reuse or close that session. Nothing was launched or driven on it, and the `demo` fixture was not inspected on a device. `T3_Fold_API35` (`emulator-5554`) was free, but its installed app is signed with another debug key (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`); installing would mean uninstalling and losing that emulator's app data, so I left it alone.

To finish it: free that session, then `agent-device open com.spadaval.lor --activity .home.HomeActivity --launch-args --es --launch-args lab_state --launch-args demo --relaunch`, swipe Home, My Day, Agent and the drawer's tabs, and read `logcat -s LorMotion` (one line a release, "goes" or "stays", and one a cancelled swipe).

### What changed

- **Swipe rules** (`Motion.kt`, `SwipeDirection.kt`). A slow sideways swipe commits 64 dp from where it started, or a fifth of the width when that is less. A slow vertical one commits at 80 dp (I lowered it from 110; the item gave no vertical number). A fling over 350 dp/s commits once it has gone 16 dp, and one flung back stays, on both axes. A swipe takes an axis when its travel along it is 1.25 times the other; a diagonal short of that waits until the finger leans.
- **Cancel** (`Follow.kt`). `followAlong` released in `finally`, so a cancelled gesture could turn the page. Now only a lift releases. A lift that arrives already consumed (how Compose delivers a cancel), a lost pointer and a cancelled coroutine each call `FollowFinger.cancel()`, which sends the follow back to where it was headed before the finger.
- **Shade** (`LauncherPages.kt`). A pull down on a Home page is followed to its lift and opens the shade only if the finger is 36 dp or more below where it pressed.
- **Drawer tabs** (`DrawerScreen.kt`, `TabBar.kt`, `Drawer.kt`). The tabs are a `HorizontalPager`. `ui.tab` and the pager follow each other, the bar marks the page being turned to and scrolls to keep it in sight (`tabBarScroll`), and the page turns a fifth of the way across. Each tab keeps its own list position while the drawer is open; before, a tab switch reset it to the top. Tabs stay 48 dp.
- **Two pages left of Home** (`LauncherPages.kt`, `HomeScreen.kt`). `launcherPanels()` returns Agent, My Day, the Home pages, then the drawer for every layout, at cells off the file's grid. No `layout.json` is rewritten and `Layout.kt` is untouched. The Agent/LoR label row and `showLor` are gone; `openAgent()` and `openLor()` replace `openAgent(lor)`.
- **Search** (`DrawerScreen.kt`, `SearchRows.kt`). The keyboard goes when the move that leaves the drawer commits, not when a finger first takes the drawer. App tiles, result rows and a contact's Call and Message open only while `results.query == ui.query` (`resultsLive`).
- **Widgets** (`WidgetHost.kt`, `LauncherPages.kt`). `viewScrolls` asks every visible view under the finger `canScrollVertically` or `canScrollHorizontally`, and the grid's finger now asks scrolling blocks about sideways swipes too.
- **Fold** (`HomeScreen.kt`). A Home page's narrow column and the wide form's left column share one `ScrollState`. The page and the drawer's tab already survived a fold; the drawer's per-tab list states are hoisted so they do too.
- **Double tap** (`HomeScreen.kt`). Removed from empty Home, with `HomePlatform.quickSend()`, which had no other caller. The Home press at rest (`HomeActivity.kt`) and the Agent page's button still open quick send.
- **Docs.** `docs/v2-product-engineering-spec.md` (Home, drawer, Navigation), `AGENTS.md`, `android/homecore/STATES.md`, and `.claude/skills/verify-lor/references/features/launcher.md`, which described the old switcher.

### Checks

- `android/mac-build.sh "$PWD" /tmp/lor-3lm3-build` on `mac`, twice: `BUILD SUCCESSFUL` (2m 8s, then 1m 44s) for `assembleDebug testDebugUnitTest testReleaseUnitTest :homecore:allTests :homecore:wasmJsBrowserDistribution`. App tests: 147 debug, 147 release, 0 failed. homecore: 246 Android host, 244 Node, 0 failed.
- New tests: the commit rules, axis lock and shade pull (`MotionTest`), a cancelled finger (`FollowTest`), the page order for three layouts and an unrewritten file (`LauncherNavigationTest`), `tabBarScroll` and `resultsLive` (`DrawerTest`), `viewScrolls` under Robolectric (`WidgetScrollTest`).
- Lab, `node scripts/lab/run.mjs scripts/lab/gestures/home/<script>.mjs --version current --state demo --out /tmp/lor-3lm3-lab/<script>` against the built `lab/` bundle served on `127.0.0.1:3861`. All twelve pass. New: `left-pages`, `drawer-tabs`, `light-swipes` (a slow 80 dp turns the page, a slow 40 dp falls back, a 30 dp flick turns it, a slow 100 dp opens and closes the drawer), `cancel` (a page dragged 250 dp and a drawer dragged 300 dp both go back after a `touchcancel`), `shade` (a 24 dp drift opens nothing, a 60 dp pull opens on the lift), `fold-keeps` (the second Home page through an unfold; the All tab and its scrolled list through a fold). Existing: `pages`, `drawer`, `app-menu`, `back-folder`, `search`, `wallpaper-keeps`.

### Not checked

- The Home page scroll through a fold has no script: `demo`'s pages do not overflow. It rests on the shared `ScrollState`.
- The search keyboard timing and stale-tap gate have a unit test for the rule but were not driven.
- The numbers are the item's starting values, checked in the lab only. How they feel on the real Fold is lor-fbn7's.
