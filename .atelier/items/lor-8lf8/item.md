---
schema: atelier.item
schema_version: 3
id: lor-8lf8
title: 'Phase 1b: Android Cloudflare Service Token, LAN-only WhatsApp backup, and reconnect-on-network-change'
status: open
mission: lor-5soc
labels:
- reset
- phase-1
- launcher
priority: high
blocked_by:
- lor-j3py
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.536016557Z
---

## Goal

Update the Android app so `/device/*` requests authenticate via Cloudflare Access Service Token headers, WhatsApp `crypt15` backups upload strictly over the LAN-only token-authenticated endpoint on unmetered Wi-Fi (never over Cloudflare or cellular), and network transitions trigger immediate sync and panel reconnection.

## Done when

- [ ] `Prefs` stores `cfAccessClientId`, `cfAccessClientSecret`, `whatsappBackupUrl`, and `whatsappBackupToken` (persisted safely in app preferences).
- [ ] `LorClient` sends `CF-Access-Client-Id` and `CF-Access-Client-Secret` on all `/device/*` requests when configured, and updates `refusal` / `describe` messages so they no longer assume Tailscale-only connectivity.
- [ ] `WhatsAppBackup` and `LorClient.uploadWhatsappBackup` require a configured LAN `whatsappBackupUrl` + `whatsappBackupToken` and an unmetered Wi-Fi network, send `Authorization: Bearer <token>`, and never fall back to the Cloudflare `baseUrl` or upload over cellular.
- [ ] A debounced `ConnectivityManager.NetworkCallback` registered at app startup triggers an immediate `SyncWorker` upload pass and notifies `LorPanel` / `T3Connection` to reconnect when a usable network becomes available.
- [ ] Kotlin unit tests cover header attachment, LAN-only backup guardrails (refusing missing LAN URL or metered network), and reconnect debounce; `android/boat-build.sh` passes.

## Scope

In: `android/app/src/main/java/com/spadaval/lor/{data/Prefs.kt,net/LorClient.kt,collect/WhatsAppBackup.kt,sync/,lor/,t3/,LorApp.kt}` and unit tests in `android/app/src/test/`.
Out: Unified Settings/Pairing UI redesign (handled in `lor-0mxp`) and installing on Sumeet's real Fold (`lor-60nm`).
