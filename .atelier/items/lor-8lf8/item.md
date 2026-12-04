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

Update the Android app so `/device/*` requests authenticate via Cloudflare Access Service Token headers scoped strictly to `baseUrl`, WhatsApp `crypt15` backups upload strictly over a Wi-Fi-bound home-verified LAN endpoint (never sending bearer token or backup bytes on foreign Wi-Fi, cellular, or Cloudflare), the new settings are editable on the existing Settings screen for Phase 1 cutover, and network transitions trigger immediate sync and panel reconnection.

## Done when

- [ ] `Prefs` stores `cfAccessClientId`, `cfAccessClientSecret`, `whatsappBackupUrl`, `whatsappBackupToken`, and `whatsappBackupServerId`, and `SettingsScreen.kt` exposes these fields so Phase 1 live cutover (`lor-60nm`) can enter them immediately.
- [ ] `LorClient` sends `CF-Access-Client-Id` and `CF-Access-Client-Secret` ONLY on requests to `baseUrl` (never to `whatsappBackupUrl`), and updates `refusal` / `describe` messages so they no longer assume Tailscale-only connectivity.
- [ ] `WhatsAppBackup` and `LorClient.uploadWhatsappBackup` bind connections to the active unmetered `TRANSPORT_WIFI` `Network` (`network.openConnection(url)`), require a private RFC1918/link-local `whatsappBackupUrl` whose host differs from `baseUrl`, and run an unauthenticated preflight `GET /device/whatsapp-backup/health` over that bound Wi-Fi network verifying `{ ok: true, service: "lor-lan-backup", server_id == prefs.whatsappBackupServerId }` BEFORE ever sending `Authorization: Bearer <token>` or backup bytes; `network_security_config.xml` scopes cleartext HTTP to private LAN backup hosts only.
- [ ] A debounced `ConnectivityManager.NetworkCallback` registered at app startup triggers an immediate `SyncWorker` upload pass and notifies `LorPanel` / `T3Connection` to reconnect when a usable network becomes available.
- [ ] Kotlin unit tests prove: `CF-Access-*` headers are scoped strictly to `baseUrl`, backup aborts before sending bearer token or bytes when the home probe fails, host is non-private/equals `baseUrl`, or network is metered/lost, and reconnect debounce works; `android/boat-build.sh` passes.

## Scope

In: `android/app/src/main/java/com/spadaval/lor/{data/Prefs.kt,net/LorClient.kt,collect/WhatsAppBackup.kt,ui/SettingsScreen.kt,sync/,lor/,t3/,LorApp.kt}`, `android/app/src/main/res/xml/network_security_config.xml`, `android/app/src/main/AndroidManifest.xml`, `android/app/src/test/`.
Out: Full unified Settings/Pairing redesign (`lor-0mxp`) and installing on Sumeet's real Fold (`lor-60nm`).
