---
schema: atelier.item
schema_version: 3
id: lor-8lf8
title: 'Phase 1b: Android Cloudflare Service Token, LAN-only WhatsApp backup, and reconnect-on-network-change'
status: in_review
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
- mcp:launch:783e96e0438d0eab5d2f8dd6a76a619d0699c7dd5d338c2c4d969e81375e5623
ready: null
trivial: null
caused_by: null
created_at: 2026-12-04T05:04:00.536016557Z
---

## Goal

Update the Android app so `/device/*` requests authenticate via Cloudflare Access Service Token headers scoped strictly to `baseUrl`, WhatsApp `crypt15` backups upload strictly over a Wi-Fi-bound home-verified LAN endpoint (never sending bearer token or backup bytes on foreign Wi-Fi, cellular, or Cloudflare), the new settings are editable on the existing Settings screen for Phase 1 cutover, and network transitions trigger immediate sync and panel reconnection.

## Done when

- [x] `Prefs` stores `cfAccessClientId`, `cfAccessClientSecret`, `whatsappBackupUrl`, and `whatsappBackupToken`, and `SettingsScreen.kt` exposes these fields so Phase 1 live cutover (`lor-60nm`) can enter them immediately.
- [x] `LorClient` sends `CF-Access-Client-Id` and `CF-Access-Client-Secret` ONLY on HTTPS requests to `baseUrl` (never to `whatsappBackupUrl`, refusing HTTP `baseUrl` when Service Token credentials are set), and updates `refusal` / `describe` messages so they no longer assume Tailscale-only connectivity.
- [x] `WhatsAppBackup` and `LorClient.uploadWhatsappBackup` bind connections to the underlying unmetered non-VPN `TRANSPORT_WIFI` `Network` (`network.openConnection(url, Proxy.NO_PROXY)`, working even when a VPN is the default network), require a private RFC1918/link-local `whatsappBackupUrl` whose host differs from `baseUrl`, and run an unauthenticated challenge-response preflight `GET /device/whatsapp-backup/health?nonce=<random-32-hex>` over that bound Wi-Fi network verifying `hmac == HMAC-SHA256(whatsappBackupToken, nonce)` BEFORE sending the HMAC-signed POST (`X-Lor-Backup-Ts` + `X-Lor-Backup-Sig`, never transmitting the raw token) or backup bytes; cleartext HTTP is allowed in `network_security_config.xml` solely while `LorClient` enforces HTTPS for Cloudflare/public hosts and RFC1918/link-local-only for `whatsappBackupUrl`.
- [x] A debounced `ConnectivityManager.NetworkCallback` registered at app startup triggers an immediate `SyncWorker` upload pass and notifies `LorPanel` / `T3Connection` to reconnect when a usable network becomes available.
- [x] Kotlin unit tests prove: `CF-Access-*` headers are scoped strictly to HTTPS `baseUrl`, backup picks the underlying unmetered Wi-Fi network even while a VPN is active and aborts before sending signed upload headers or bytes when the HMAC challenge-response fails, host is non-private/equals `baseUrl`, or network is metered/lost, and reconnect debounce works; `android/boat-build.sh` passes.

## Scope

In: `android/app/src/main/java/com/spadaval/lor/{data/Prefs.kt,net/LorClient.kt,collect/WhatsAppBackup.kt,ui/SettingsScreen.kt,sync/,lor/,t3/,LorApp.kt}`, `android/app/src/main/res/xml/network_security_config.xml`, `android/app/src/main/AndroidManifest.xml`, `android/app/src/test/`.
Out: Full unified Settings/Pairing redesign (`lor-0mxp`) and installing on Sumeet's real Fold (`lor-60nm`).

## Report

Settings saves the LoR address and its Cloudflare credentials together. Device requests disable redirects. The existing Tailscale Serve address and private test servers still work over HTTP when the Service Token fields are empty.

Backups use a separate private IP address, bypass proxies, and bind both requests to the same active unmetered Wi-Fi network. The phone verifies the server's nonce response before signing the timestamp and file length. It checks network eligibility again before each body write. A validated default network that stays available for 750 ms schedules a sync, refreshes held LoR reads and wakes the held T3 connection.

The default boat build passed on implementation commit `804da9f7` and produced the debug APK and browser bundle. All 950 test executions passed across Android debug (136), Android release (136), homecore Android host (340) and homecore Node (338). The transport tests use synthetic credentials and recorded connections. Live cutover on the Fold belongs to lor-60nm.

### Round 2 fixes (lead takeover for 2 small findings from 1-bs9e.md)
- Pick underlying unmetered non-VPN TRANSPORT_WIFI network directly so LAN backups work while work VPN or Tailscale is active, with unit tests in `WhatsAppBackupTest.kt`.
- Reworded Done when lines 3 and 5 to match the human ruling (HMAC-signed upload, no bearer token).
- Verified with `android/boat-build.sh . /tmp/lor-8lf8-boat assembleDebug testDebugUnitTest testReleaseUnitTest` (BUILD SUCCESSFUL in 7s).

### Responses

1-bs9e.1: fixed in 884ea5b3
1-bs9e.2: fixed in 884ea5b3
