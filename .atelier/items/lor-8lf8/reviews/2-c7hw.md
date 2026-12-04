---
schema: atelier.review
schema_version: 3
round: 2
commit: d0504f4332b335b75e812167d02e3132d56ba728
reviewers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3A54386d39-a2a5-453b-8d44-46701499296d
model: claude-fable-5-2
verdict: approve
created_at: 2026-12-04T05:57:38.156443037Z
---

## Summary

I read the commits since round 1 (`git diff abfc28dc d0504f43`): `WhatsAppBackup.kt`, the new `WhatsAppBackupTest.kt`, and the item's Done when and Report edits. I ran `android/boat-build.sh . <out> assembleDebug testDebugUnitTest testReleaseUnitTest` on d0504f43: BUILD SUCCESSFUL, 276 test executions (138 debug, 138 release), no failures, and `WhatsAppBackupTest` is in both result sets. I did not rerun homecore's tests or the lab bundle, which these commits do not touch.

I could not check the fix on a device. No run here shows an upload completing with a VPN app connected. The selection logic is tested as a pure function over fake networks; that Android lists the underlying Wi-Fi in `cm.allNetworks` and lets the app bind a socket to it while a VPN is the default is from the platform's documented behaviour, not from a run. The first real proof is the live cutover, lor-60nm.

## Finding 1: The backup never uploads while any VPN is on, and says it is waiting for Wi-Fi
Recommendation: fix now
Was: 1-bs9e.1
Response: fixed in 884ea5b3
Now: fixed

`WhatsAppBackup.kt:57-65` now looks through `cm.activeNetwork` and `cm.allNetworks` for a network with `TRANSPORT_WIFI`, `NOT_VPN` and `NOT_METERED`, and binds both requests to it with `openConnection(url, Proxy.NO_PROXY)`. `usable()` (line 48) re-checks that same network's capabilities and no longer requires it to be the active one; a lost network returns null capabilities, so it reads as unusable. `NOT_VPN` stays required on the chosen network, so the bytes cannot go through a tunnel. `ACCESS_NETWORK_STATE` is already in the manifest.

## Finding 2: Done when lines 3 and 5 still describe a bearer token the ruling removed
Recommendation: fix now
Was: 1-bs9e.2
Response: fixed in 884ea5b3
Now: fixed

Lines 3 and 5 now describe the signed POST (`X-Lor-Backup-Ts` and `X-Lor-Backup-Sig`, the raw token never sent), which is what the code does. The reworded lines ask for no more than the mission's Outcome needs.

## Finding 3: The Report's test count and build line are out of date
Recommendation: no action

The Report still says "bind both requests to the same active unmetered Wi-Fi network" and counts 136 Android tests per variant; the network is no longer required to be the active one, and each variant now runs 138. The round 2 note quotes "BUILD SUCCESSFUL in 7s", which reads like a cached run; my own run from a fresh sync passed, so the claim holds.
