---
schema: atelier.review
schema_version: 3
round: 2
commit: aefa503e7a294d387a15ff787a4b7a3f08bddc54
reviewers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3Ab0e1002e-31bb-40f7-a727-94c7588696b5
model: gpt-6.2-astra
verdict: changes
created_at: 2026-12-04T05:14:15.353792399Z
---

## Summary

I checked the revised mission and item criteria against the settled brief and all ten prior findings. I traced backup routing in the current server and checked the inference trial’s decision record. Live routing and inference quality remain field checks.

## Finding 1: Critical: Bind each identity to the proxy that verified it
Recommendation: fix now
Was: 1-08yg.1
Now: fixed

Each proxy now has its own listener, identity check and negative test. The phone credential has a device-only scope.

## Finding 2: Critical: Prove backups stay on home Wi-Fi before transmitting
Recommendation: fix now
Was: 1-08yg.2
Now: kept

Architecture lines 22 and 30 allow cleartext HTTP and use a publicly readable static server ID as proof of home identity. Matching that value cannot authenticate the peer receiving the subsequent POST. Wi-Fi binding addresses cellular failover. Require server-authenticated encrypted transport for the upload itself, with the phone verifying the home identity before sending secrets. Check rejection of an untrusted peer with the expected public ID.

## Finding 3: Important: Retire conflicting work when pruning its deliverables
Recommendation: fix now
Was: 1-08yg.3
Now: fixed

lor-xs1y owns retirement of conflicting work and verification of the retained browser lab.

## Finding 4: Important: Check that a nightly project update reaches its card
Recommendation: fix now
Was: 1-08yg.4
Now: fixed

lor-i6wd now checks the CLI write and card read with an existing active task.

## Finding 5: The Tailscale fallback lets a request through the tunnel skip the Cloudflare check
Recommendation: fix now
Was: 1-yfnd.1
Now: fixed

The Cloudflare listener requires a signed Access assertion independently of the Tailscale listener.

## Finding 6: The live cutover waits for the end of Phase 3, so the phone stays silent for the whole mission
Recommendation: fix now
Was: 1-yfnd.2
Now: fixed

lor-60nm depends only on the two connectivity items. The existing Settings screen exposes the required fields. lor-ancv owns the later install.

## Finding 7: Phase 2's numbers have no stated source once confirmation is gone
Recommendation: fix now
Was: 1-yfnd.3
Now: fixed

lor-00gq defines the direct commitment writers and duration threshold. lor-syp7 seeds the category intents. Uncommitted fill stays outside counted hours.

## Finding 8: The nightly half of Phase 3 points at the wrong files and has no check
Recommendation: fix now
Was: 1-yfnd.4
Now: kept

The revision fixes the prompt location, live-page sync, card readback and stale-fact handling. lor-i6wd still requires nightly recategorization after lor-tijy alone. The trial produces evidence. The separate lor-uxcl item, line 30, records Sumeet’s decision on whether inference goes into the nightly run. Make automatic commitment writes contingent on that decision and specify that a negative decision leaves inference off. Other nightly work can proceed independently.

## Finding 9: Two open missions and a dozen startable items still plan the work this mission deletes
Recommendation: fix now
Was: 1-yfnd.5
Now: fixed

lor-xs1y names the superseded missions and loose items and requires reconciliation of the held review.

## Finding 10: `lor-0mxp` is seven features in one item, and "one visual language" has no check
Recommendation: fix now
Was: 1-yfnd.6
Now: fixed

The three Android items now have separate acceptance checks, including emulator screenshot comparisons against DESIGN.md.

## Finding 11: Critical: The transition still exposes backup uploads through Tailscale
Recommendation: fix now

Architecture lines 9–12 retain the Tailscale listener and specify only an API path exclusion. The current owner listener forwards other routes to the app (scripts/serve.mjs lines 64–71), whose device handler accepts the backup directly (src/routes/device/$.ts line 22). The revised lor-j3py checks refusal on the Cloudflare listener only. That leaves remote upload available to a previously installed phone over cellular during the transition. Require both remote listeners to refuse the backup route, including for an authenticated owner, and cover that in the Phase 1 server criteria.
