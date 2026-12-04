---
schema: atelier.review
schema_version: 3
round: 1
commit: abfc28dc152190fd6fe08e10553fb47f9c7f978a
reviewers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A4d961181-bb83-4ec9-966c-8fcce0a056ac
model: claude-fable-5-2
verdict: changes
created_at: 2026-12-04T05:49:37.243725597Z
---

## Summary

I read the whole diff (`git diff main...abfc28dc`) against each Done when line, the mission's ruling in `.atelier/missions/lor-5soc/notes.md`, and the server's side of the protocol in `src/server/access.ts` (`lanBackup`, lines 307-364).

What holds:

- The phone's upload matches the server and the ruling. The probe sends a 32-hex nonce and compares `HMAC-SHA256(token, nonce)` in lower-case hex; the POST carries `X-Lor-Backup-Ts` in epoch seconds and `X-Lor-Backup-Sig = HMAC-SHA256(token, ts + ":" + length)` with a fixed `Content-Length`. The raw token is never put in a header (`net/BackupWifi.kt`), and the test asserts no header value equals it.
- `CF-Access-*` headers are set only in `LorClient.request`, whose URL comes from `ServerSettings.deviceUrl`. That refuses HTTP when either credential is set, refuses one credential without the other, and refuses a base host equal to the backup host. Redirects are off on device requests and on both backup requests.
- The backup address must be a numeric RFC1918 or link-local literal (`privateAddress`); names, loopback, CGNAT, `172.32/12`, zero-padded octets and userinfo are refused before any connection.
- `NetworkRecovery` is a small state machine on one handler; a validated default network that survives 750 ms enqueues a unique one-time `SyncWorker`, refreshes the held `LorReads` and restarts a held `T3Connection`. `startServices` runs once (`ServiceGate`), so one callback is registered.
- `Sync.run` catches `Exception` around both the ingest and the backup, so a refused setting (`IllegalArgumentException`) becomes a sync error line and does not crash the worker.

What I ran: `android/boat-build.sh . /tmp/lor-verify/lor-8lf8-review` at `abfc28dc` on boat: BUILD SUCCESSFUL. Android debug 136 tests, release 136, homecore Android host 340, 0 failures and 0 errors, with `LorTransportTest` and `NetworkRecoveryTest` in both app variants. The log is `/tmp/lor-verify/lor-8lf8-review.log`. I did not recount the homecore Node tests separately; the task ran in the same successful build.

What I could not check: nothing ran on a device or emulator. `WhatsAppBackup.usable()` and the `ConnectivityManager` callback use Android classes the unit tests replace with fakes, so their behaviour on a real network (Finding 1) is from reading the code and Android's documented behaviour, not from a run. No upload was made against the real or test LAN listener.

Notes that need no action: the change touches files outside the Scope line's list (`android/homecore/.../ui/SettingsTab.kt`, where the Settings fields are drawn, the new `net/ServerSettings.kt`, `net/BackupWifi.kt`, `NetworkRecovery.kt`, four one-line callers of `LorClient`, and the spec). Each is needed by the change. An HTTP LoR address that is neither `Prefs.DEFAULT_SERVER` nor a private IP literal (for example a `100.x` Tailscale IP or a short MagicDNS name) is now refused with "Use HTTPS for the LoR address", which is stricter than Done when line 2 asks; I think that is the right side to err on, but lor-60nm should know if the Fold has such an address saved.

## Finding 1: The backup never uploads while any VPN is on, and says it is waiting for Wi-Fi
Recommendation: fix now

`android/app/src/main/java/com/spadaval/lor/collect/WhatsAppBackup.kt:34-44` takes `cm.activeNetwork` and requires that same network to have `TRANSPORT_WIFI`, `NET_CAPABILITY_NOT_VPN` and `NOT_METERED`, and to still be `cm.activeNetwork`. When a VPN applies to the app (Tailscale, or the work VPN), Android's active network is the VPN's `Network`, which lacks `NOT_VPN`. So `usable()` is false for as long as the VPN is up, at home on Wi-Fi included, and every sync reports "WhatsApp backup waiting for unmetered Wi-Fi".

This is the case the mission exists for. `docs/shaping/lor-reset.md:17,46,67` records that the phone runs a work VPN and Tailscale, and that the backup has been stale since Oct 30 because of it. Tailscale also stays in use on the phone for adb and until lor-60nm. As written, the backup's arrival still depends on no VPN being up at the moment a sync runs.

What I would accept: the phone picks the Wi-Fi network itself, not the default network. For example, look through `cm.allNetworks` (or hold a `NetworkRequest` for `TRANSPORT_WIFI`) for a network with `TRANSPORT_WIFI`, `NOT_VPN` and `NOT_METERED`, bind both requests to it with `openConnection(url, Proxy.NO_PROXY)`, and have `usable()` re-check that network's capabilities without requiring it to be the active one. Keeping `NOT_VPN` on the chosen network is right: the bytes must not go through a tunnel. If a VPN in lockdown mode blocks the bound socket, the upload fails with an IO error, which is fine. I know this from reading, not from a device run; if the implementer shows on the emulator that an upload completes with a VPN app connected, that settles it either way.

## Finding 2: Done when lines 3 and 5 still describe a bearer token the ruling removed
Recommendation: fix now

`.atelier/items/lor-8lf8/item.md` line 3 says the probe runs "BEFORE ever sending `Authorization: Bearer <token>` or backup bytes", and line 5 says tests prove the backup "aborts before sending bearer token". Both are ticked. The code sends no bearer token at all, which is correct under the 2026-12-04 ruling in `.atelier/missions/lor-5soc/notes.md` and matches the server, which answers a bearer with 401. The ticked lines therefore claim something the change deliberately does not do. Reword both to the signed upload (`X-Lor-Backup-Ts` and `X-Lor-Backup-Sig`, the raw token never sent) so the item says what was built.

## Finding 3: Two messages that mislead when settings are incomplete or Access redirects
Recommendation: defer

With the WhatsApp sensor on and no LAN address entered, which is the Fold's state between installing this build and lor-60nm, `ServerSettings.backupUrl()` throws "Enter an HTTP or HTTPS server address" and the sync error reads "WhatsApp: Enter an HTTP or HTTPS server address", with nothing saying it means the backup address. And `LorClient.refusal` gives the credentials hint only for 401 and 403; with redirects off, a Cloudflare Access policy that answers a bad Service Token with a 302 to its login page shows as "302: " and whatever the body starts with. Neither loses data. Both fit the Settings rework in lor-0mxp.
