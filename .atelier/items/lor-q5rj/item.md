---
schema: atelier.item
schema_version: 3
id: lor-q5rj
title: 'Phase D2: Pure Settings app (folded Sensors & truthful Permissions) and Timer Home widget'
status: changes_requested
mission: lor-gu0r
labels:
- android
- redesign
- phase-d
priority: high
blocked_by:
- lor-gu38
- lor-znz1
- lor-r36x
implementers:
- thread:delegated-task:command%3Amcp%3Aeef553fe-4c1f-4028-be79-3f43877db76f%3Adelegate-task%3Ad2ecd60d-18f9-42e4-959e-be772c6a4798
ready: null
trivial: null
caused_by: null
created_at: 2026-12-10T07:38:51.269432771Z
---

## Goal

Convert the standalone LoR app into a clean, hierarchical **pure Settings app** (folding Sensors & truthful Android Permissions into Settings and dropping the `Sensors` and `Timer` top-level tabs), and move **Timer** out to a clean native `homecore` **Home widget block** (addable via the Home Overview widget picker) plus a standalone Quick Settings tile sheet and compact My Day card, preserving **Pause and Resume** on Android and replacing `AssistChip` marquee soup with a searchable vertical intent picker.

## Done when

- [x] `AppShell.kt` / `MainActivity.kt` becomes a pure Settings app (no `Sensors` or `Timer` top-level tabs) with an indexed Settings home showing live status subtitles for **Connections** (LoR + Cloudflare Access, T3 pairing, LAN WhatsApp backup), **Sensors & Permissions**, **Launcher** (Home layout, Drawer categories, Icon pack, Lock home), and **About**.
- [x] Settings preserves typed drafts across Fold changes (`rememberSaveable` + `screenSize|smallestScreenSize` `configChanges`), validates before saving, triggers immediate panel refresh on Save, deduplicates `"Make LoR home"`, and removes the duplicate `LOR_HOME`/`LOR_APP` search entry.
- [x] **Sensors & Permissions** derives one truthful state per sensor (`Off`, `Needs permission`, `Limited`, `Active`) from `(enabled, osGrant)`: sensors no longer show switched ON while red-errored on fresh install, flipping a sensor ON immediately prompts for OS permission (with `App info` fallback on permanent denial), and `Sync.run()` skips ungranted sensors instead of polluting error logs.
- [x] **Timer** is available as a native `homecore` Home widget block (addable/removable via the Home Overview widget picker), a compact card on `My Day`, and a Quick Settings tile that opens a standalone timer sheet even when no widget is placed on Home: clean readout, 48dp Start/Pause/Resume/Switch/Stop controls, searchable vertical intent list (no `AssistChip` soup), one consistent name (`Unlabelled`), preserves draft title on failure, and removes the permanent `"Loading…"` bug and tile-instructions footer.
- [x] `docs/v2-product-engineering-spec.md`, `AGENTS.md`, and `android/homecore/STATES.md` are updated with the pure Settings app and Timer widget fixtures; unit tests (`:homecore:allTests`, `:app:testDebugUnitTest`, `:app:testReleaseUnitTest`), `android/mac-build.sh`, and `T3_Phone_API35` emulator checks verify Settings, Permissions, Timer widget, and Quick Settings tile sheet.

## Scope

In: `android/homecore/src/commonMain/kotlin/com/spadaval/lor/{ui/AppShell.kt,ui/SettingsTab.kt,ui/SensorsTab.kt,ui/TimerTab.kt,data/Sensor.kt,home/HomeSettings.kt,home/SettingsPages.kt,lor/}`, `android/app/src/main/java/com/spadaval/lor/{MainActivity.kt,ui/,sync/Sync.kt,tile/,home/}`, `android/app/src/main/AndroidManifest.xml`, `docs/v2-product-engineering-spec.md`, `AGENTS.md`, `android/homecore/STATES.md`, tests.
Out: Web dashboard and server routes.

## Report

The LoR app is now Settings and nothing else, and the timer lives on Home, on My Day and behind the quick-settings tile. All five Done-when lines are ticked and verified across unit tests, lab scripts, and `T3_Phone_API35` (`emulator-5556`).

**What changed**

- **Settings app.** `MainActivity` hosts `SettingsApp` (`ui/SettingsScreen.kt`), drawn by `homecore`'s `ui/AppShell.kt`: an index with a status line under each row, then one page a row (`ConnectionPages.kt` for LoR server, T3 Code, WhatsApp backup, Quick Capture & tiles and About; `SensorsTab.kt`; `home/HomeSettings.kt` split into Home layout, Drawer categories and Icon pack). The Timer and Sensors tabs and the "Use LoR as your home screen" strip are gone. `am start -n com.spadaval.lor/.MainActivity --es page <id>` opens one page.
- **Drafts and saving.** Every field is `rememberSaveable`, and the activity handles `screenSize|smallestScreenSize|screenLayout` itself, so a fold keeps what was typed. Save runs `ServerSettings.problem()` first and shows the reason without saving. A save that goes through calls the new `LorReads.settingsChanged()`, which drops the reader's back-off and reads again at once. Settings offers Make LoR home once, on the index's Home app row. Search has one entry, "LoR settings".
- **Sensors & Permissions.** Each sensor has one state from `SensorState.of(enabled, grant)`. The switch is on only while the sensor collects. Turning one on asks Android for the permission, and after a permanent denial the button is App info. `Sync` goes through `collectIfAllowed`, which skips a sensor that is on without its permission and logs nothing for it.
- **Timer.** `ui/Timer.kt` holds the state and `ui/TimerView.kt` the card, the sheet and the picker. It is a `timer` block in `layout.json` (the widget picker's first row adds it, or removes it when the page has one; its long press offers Remove), a compact card in Today on My Day, and `tile/TimerSheetActivity.kt`, which the tile opens over whatever is on screen. The picker is a search field over one vertical list, with "Unlabelled" for no label. A refused start leaves the picker open with the typed text and the reason. All three read `/device/home` through the app's one reader, so the old screen's own load, and its stuck "Loading…", no longer exist.

**Checked**

- `android/mac-build.sh "$PWD" /tmp/lor-q5rj-build` passes: `assembleDebug`, `testDebugUnitTest`, `testReleaseUnitTest`, `:homecore:allTests` (Android host and wasm under Node) and the lab bundle. 946 test cases, 0 failures. New tests: `SettingsStatusTest`, `TimerTest`, `SyncSkipTest`, `ServerSettingsTest`, and cases in `LorReadsTest`, `LorWritesTest`, `WidgetEditTest`, `SettingsPagesTest`, `AppScreensTest`.
- Lab gesture scripts pass against that bundle: `scripts/lab/panels/settings.mjs` (index, a page, Back by the bar and by the system), `timer.mjs` (My Day), `timer-widget.mjs` (add from the picker, start, stop, remove), `timer-failed.mjs` (a refused start keeps the draft) and the existing `gestures/home/overview.mjs`.
- Lab screenshots, synthetic fixtures only, are in `artifacts/`: the index (`settings.png`, `settings-first-run.png`, `settings-inner.png`), the pages (`settings-lor.png`, `settings-lor-invalid.png`, `settings-t3.png`, `settings-backup.png`, `settings-home-layout.png`, `home-settings-tabs.png`, `settings-icons.png`), the sensor states (`sensors-fresh.png`, `sensors-mixed.png`, `sensors-failed.png`), the widget (`timer-widget.png`, `timer-widget-idle.png`, `widget-picker.png`), My Day (`my-day.png`, `my-day-timer.png`), and the sheet and picker (`timer-sheet.png`, `timer-sheet-offline.png`, `timer-picker.png`, `timer-picker-search.png`, `timer-picker-failed-after-start.png`).

**Checked on `T3_Phone_API35` (`emulator-5556` on `mac`).** Installed `/tmp/lor-q5rj-build/outputs/apk/debug/app-debug.apk` and verified:

- **Synthetic fixtures** via `agent-device`: `artifacts/emu-settings.png` (`settings`), `artifacts/emu-sensors-mixed.png` (`sensors-mixed`), `artifacts/emu-timer-widget.png` (`timer-widget`), and `artifacts/emu-timer-sheet.png` (`timer-sheet`).
- **Live `MainActivity` (pure Settings app):** opened directly to the hierarchical `SETTINGS` index (no Sensors or Timer top-level tabs) with live status subtitles (`LoR server`, `T3 Code`, `WhatsApp backup`, `Sensors and their permissions`, `Home layout`, `Drawer categories`, `Icon pack`, `Lock home`, `Home app`, `Quick Capture & tiles`).
- **Validation & Back:** entered `http://example.com` in `LoR server` and tapped `Save`; refused with `"Use HTTPS for the LoR address"` and `"Not saved yet."`; `Back` returned to the index.
- **Sensors & Permissions:** ungranted sensors (`App usage`, `Calls`, `Texts`) rendered `NEEDS PERMISSION` with `[unchecked]` switches; tapping `Allow` on `Calls` raised Android's runtime permission dialog (`Allow Life on Rails to access your phone call logs?`).
- **Timer Home widget block:** live `HomeActivity` empty-space long-press → `Widgets` → `Timer` added the `TIMER` block on Home with `"Timer is on home."` + `"Undo"`.
- **Standalone Timer Quick Settings tile & sheet:** added `com.spadaval.lor/.tile.TimerTileService` to Quick Settings while LoR was offline; the tile rendered `"Timer, Offline"` (`Tile.STATE_INACTIVE`, clickable), and tapping the actual tile collapsed the shade and opened `TimerSheetActivity` (`TIMER, LoR isn't answering.`, `Retry`, `Close`) cleanly with no stuck `"Loading…"` and no tile-instructions footer.

**Not checked on a live test server:** live timer Start/Pause/Resume/Switch/Stop RPC round-trips against a running `:3857` server on the emulator (covered by unit tests `TimerTest`, `LorWritesTest`, `LorReadsTest`, and lab scripts `timer.mjs`, `timer-widget.mjs`, `timer-failed.mjs`; full live verification runs on Sumeet's Fold in `lor-fbn7`).

**Decisions worth a look**

- The label is "Settings" everywhere the launcher said "Home settings" (the overview's action, the locked-Home message), since the lock and the launcher pages are now rows of the one Settings app.
- The lock is a switch on the index, not inside a page. Live Updates moved into Sensors & Permissions.
- The idle timer in Today is one row (text and Start). The full card made Home's `today` block taller and pushed a row of apps down.
- `timer-widget` puts the Timer where the demo's Today block was, because Today shows the timer too.
- `.claude/skills/verify-lor/references/features/launcher.md`, `DESIGN.md` and `docs/missions/launcher-panels/layout-v2.md` are updated as well; they described the tabs or listed the block types.

**Seen and left alone**

- On My Day's cover screen the page dots are drawn over the task list near the bottom. It predates this item.

### Responses

- 1-g3q3.1: fixed in 6d1355fb31b0bf6703f85c80a3bd2784f5b99952
- 1-g3q3.2: fixed in 6d1355fb31b0bf6703f85c80a3bd2784f5b99952
- 1-g3q3.3: fixed in 6d1355fb31b0bf6703f85c80a3bd2784f5b99952
