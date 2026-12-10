---
schema: atelier.item
schema_version: 3
id: lor-q5rj
title: 'Phase D2: Pure Settings app (folded Sensors & truthful Permissions) and Timer Home widget'
status: building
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

- [ ] `AppShell.kt` / `MainActivity.kt` becomes a pure Settings app (no `Sensors` or `Timer` top-level tabs) with an indexed Settings home showing live status subtitles for **Connections** (LoR + Cloudflare Access, T3 pairing, LAN WhatsApp backup), **Sensors & Permissions**, **Launcher** (Home layout, Drawer categories, Icon pack, Lock home), and **About**.
- [ ] Settings preserves typed drafts across Fold changes (`rememberSaveable` + `screenSize|smallestScreenSize` `configChanges`), validates before saving, triggers immediate panel refresh on Save, deduplicates `"Make LoR home"`, and removes the duplicate `LOR_HOME`/`LOR_APP` search entry.
- [ ] **Sensors & Permissions** derives one truthful state per sensor (`Off`, `Needs permission`, `Limited`, `Active`) from `(enabled, osGrant)`: sensors no longer show switched ON while red-errored on fresh install, flipping a sensor ON immediately prompts for OS permission (with `App info` fallback on permanent denial), and `Sync.run()` skips ungranted sensors instead of polluting error logs.
- [ ] **Timer** is available as a native `homecore` Home widget block (addable/removable via the Home Overview widget picker), a compact card on `My Day`, and a Quick Settings tile that opens a standalone timer sheet even when no widget is placed on Home: clean readout, 48dp Start/Pause/Resume/Switch/Stop controls, searchable vertical intent list (no `AssistChip` soup), one consistent name (`Unlabelled`), preserves draft title on failure, and removes the permanent `"Loading…"` bug and tile-instructions footer.
- [ ] `docs/v2-product-engineering-spec.md`, `AGENTS.md`, and `android/homecore/STATES.md` are updated with the pure Settings app and Timer widget fixtures; unit tests (`:homecore:allTests`, `:app:testDebugUnitTest`, `:app:testReleaseUnitTest`), `android/mac-build.sh`, and `T3_Phone_API35` emulator checks verify Settings, Permissions, Timer widget, and Quick Settings tile sheet.

## Scope

In: `android/homecore/src/commonMain/kotlin/com/spadaval/lor/{ui/AppShell.kt,ui/SettingsTab.kt,ui/SensorsTab.kt,ui/TimerTab.kt,data/Sensor.kt,home/HomeSettings.kt,home/SettingsPages.kt,lor/}`, `android/app/src/main/java/com/spadaval/lor/{MainActivity.kt,ui/,sync/Sync.kt,tile/,home/}`, `android/app/src/main/AndroidManifest.xml`, `docs/v2-product-engineering-spec.md`, `AGENTS.md`, `android/homecore/STATES.md`, tests.
Out: Web dashboard and server routes.
