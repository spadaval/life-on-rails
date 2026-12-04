---
schema: atelier.item
schema_version: 3
id: lor-8lf8
title: 'Phase 1b: Android Cloudflare Service Token, LAN-only WhatsApp backup, and reconnect-on-network-change'
status: building
mission: lor-5soc
labels:
- reset
- phase-1
- launcher
priority: high
blocked_by:
- lor-j3py
implementers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3Ac2d9b3e9-dc73-4a5d-8f62-05eae1be6084
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.536016557Z
---

## Goal

Update the Android app so `/device/*` requests authenticate via Cloudflare Access Service Token headers scoped strictly to `baseUrl`, WhatsApp `crypt15` backups upload strictly over a Wi-Fi-bound home-verified LAN endpoint (never sending bearer token or backup bytes on foreign Wi-Fi, cellular, or Cloudflare), the new settings are editable on the existing Settings screen for Phase 1 cutover, and network transitions trigger immediate sync and panel reconnection.

## Done when

- [ ] `Prefs` stores `cfAccessClientId`, `cfAccessClientSecret`, `whatsappBackupUrl`, and `whatsappBackupToken`, and `SettingsScreen.kt` exposes these fields so Phase 1 live cutover (`lor-60nm`) can enter them immediately.
- [ ] `LorClient` sends `CF-Access-Client-Id` and `CF-Access-Client-Secret` ONLY on HTTPS requests to `baseUrl` (never to `whatsappBackupUrl`, refusing HTTP `baseUrl` when Service Token credentials are set), and updates `refusal` / `describe` messages so they no longer assume Tailscale-only connectivity.
- [ ] `WhatsAppBackup` and `LorClient.uploadWhatsappBackup` bind connections to the active unmetered `TRANSPORT_WIFI` `Network` (`network.openConnection(url)`), require a private RFC1918/link-local `whatsappBackupUrl` whose host differs from `baseUrl`, and run an unauthenticated challenge-response preflight `GET /device/whatsapp-backup/health?nonce=<random-32-hex>` over that bound Wi-Fi network verifying `hmac == HMAC-SHA256(whatsappBackupToken, nonce)` BEFORE ever sending `Authorization: Bearer <token>` or backup bytes; cleartext HTTP is allowed in `network_security_config.xml` solely while `LorClient` enforces HTTPS for Cloudflare/public hosts and RFC1918/link-local-only for `whatsappBackupUrl`.
- [ ] A debounced `ConnectivityManager.NetworkCallback` registered at app startup triggers an immediate `SyncWorker` upload pass and notifies `LorPanel` / `T3Connection` to reconnect when a usable network becomes available.
- [ ] Kotlin unit tests prove: `CF-Access-*` headers are scoped strictly to HTTPS `baseUrl`, backup aborts before sending bearer token or bytes when the HMAC challenge-response fails, host is non-private/equals `baseUrl`, or network is metered/lost, and reconnect debounce works; `android/boat-build.sh` passes.

## Scope

In: `android/app/src/main/java/com/spadaval/lor/{data/Prefs.kt,net/LorClient.kt,collect/WhatsAppBackup.kt,ui/SettingsScreen.kt,sync/,lor/,t3/,LorApp.kt}`, `android/app/src/main/res/xml/network_security_config.xml`, `android/app/src/main/AndroidManifest.xml`, `android/app/src/test/`.
Out: Full unified Settings/Pairing redesign (`lor-0mxp`) and installing on Sumeet's real Fold (`lor-60nm`).
