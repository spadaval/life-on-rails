---
schema: atelier.review
schema_version: 3
round: 3
commit: 8b42776776c1287d403a00925d531850c6446fbd
reviewers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3Aea7a944b-d7e3-49ff-9d9c-fc0ee289b7bd
model: claude-fable-5-2
verdict: approve
created_at: 2026-12-04T05:18:26.094159273Z
---

## Summary

Round 3 of the plan review. I read the diff from aefa503 to 8b42776 for the mission, `architecture.md` and the five changed items (`lor-60nm`, `lor-8lf8`, `lor-i6wd`, `lor-j3py`, `lor-xs1y`), and judged the three findings carried from 2-zml0 against it. I checked the plan's claims in the code: the owner listener in `scripts/serve.mjs:64-71` forwards everything but `/api/` to the app today, and `src/routes/device/$.ts:22` accepts `POST /device/whatsapp-backup` there, so the new `403` on `:3848` is a real change the plan now states and tests; `src/db/pages/agent.md:41` already has the nightly label blocks with `lor recategorize`, and line 44 is the no-edit rule on `me`; `lor-uxcl` exists, is `needs-human`, and its Done when asks for Sumeet's "call on whether inference goes into the nightly"; `lor-tijy` is done on `main`. I searched the mission, `architecture.md` and the three connectivity items for leftover `server_id` references and found none.

All three carried findings are fixed. Four new findings are deferred to the items they concern or are notes; none stops the mission from reaching its Outcome.

What I could not check: the live Cloudflare account and `cloudflared` in front of `:3851`, anything on the real Fold or the home network, and whether the nightly prompt does what it says. The plan lists all three as not proven at merge. I read the other round-2 review (2-9f86) for its deferred findings, which this revision also answers; I did not read any other round-3 review.

## Finding 1: Critical: Prove backups stay on home Wi-Fi before transmitting
Recommendation: fix now
Was: 2-zml0.2
Now: fixed
The fixed public `server_id` is gone. The phone now sends a random 32-hex nonce and sends the bearer token and the backup only after the server answers with `HMAC-SHA256(LOR_LAN_BACKUP_TOKEN, nonce)` (`architecture.md` lines 22 and 30, `lor-j3py` and `lor-8lf8` Done when, mission Outcome). A machine on another network at the same private address cannot answer without the token, and a recorded answer is useless against a fresh nonce, so the case the finding named (a peer that copies the public ID) is refused, and `lor-8lf8` tests the abort on a failed challenge. `CF-Access-*` headers are now also limited to an HTTPS `baseUrl`. Round 2 asked for encrypted transport for the upload itself. I withdraw that part as a condition: what the Outcome promises is that nothing is sent on foreign Wi-Fi or cellular, and the challenge plus the Wi-Fi binding gives that. What is left is someone already inside the home network, which is Finding 4.

## Finding 2: The nightly half of Phase 3 points at the wrong files and has no check
Recommendation: fix now
Was: 2-zml0.8
Now: fixed
`lor-i6wd` is now blocked by `lor-uxcl` as well as `lor-tijy` (item front matter and mission Scope), so the item cannot start before Sumeet has given his call on whether inference goes into the nightly. The nightly already labels blocks with `lor recategorize` today (`src/db/pages/agent.md:41`), so the item adds no new write permission. The plan still does not say what the item builds if his call is no; that is Finding 5.

## Finding 3: Critical: The transition still exposes backup uploads through Tailscale
Recommendation: fix now
Was: 2-zml0.11
Now: fixed
Both remote listeners now refuse the route: the mission Outcome, `architecture.md` line 11 and `lor-j3py`'s second Done when line have `:3848` return `403` for `/device/whatsapp-backup`, and the item's test line covers the refusal "on both `:3848` and `:3851`". The mission's own `phase1-connectivity` criterion names only the `:3851` refusal; the item's test line carries the `:3848` one, which is enough.

## Finding 4: The LAN upload still sends the token in cleartext on the home network
Recommendation: defer
For `lor-j3py` and `lor-8lf8`. After the challenge passes, `POST /device/whatsapp-backup` sends `Authorization: Bearer <LOR_LAN_BACKUP_TOKEN>` over plain HTTP, and that token is also the HMAC key. A device on the home Wi-Fi that can read or redirect the phone's traffic learns the token, and with it can answer the challenge anywhere and post forged backups. That takes an attacker already inside the home network, the `crypt15` file is itself encrypted, and before this mission the same bytes rode Tailscale, so I rate it low and do not hold the plan. If the implementer wants to close it cheaply: never send the token, and authenticate the upload with an HMAC over a second server-issued nonce (with a different prefix from the probe's, since the health endpoint signs any nonce a caller gives it).

## Finding 5: `lor-i6wd` does not say what it builds if Sumeet's call is no
Recommendation: defer
For `lor-i6wd`. Its second Done when line and the mission Outcome say unconditionally that the nightly "attribute[s] time at the project level via `lor recategorize`". `lor-uxcl` can end with "inference does not go into the nightly". When the item is made ready, have it record his call and state the no branch: step 7's labelling comes out of `agent.md` (or stays as it is, his choice), and the rest of the item (card summaries, stale-fact audit, brief and wall line) goes ahead. With confirmation removed in `lor-00gq`, a nightly label is counted time with no review step, so this line matters more than it did.

## Finding 6: Backups stop between the server deploy and the phone install
Recommendation: no action
Once `lor-j3py` is deployed, the app on the Fold today gets `403` for its backup upload over Tailscale until the `lor-8lf8` build is installed and configured. `lor-60nm` does both in one sitting, and WhatsApp backs up daily, so the gap loses nothing. If `lor-j3py` is deployed on its own after merge (the usual habit), expect refused backups in the phone's log until `lor-60nm`.

## Finding 7: `architecture.md` lags the items in two places
Recommendation: no action
Line 69 says `lor-i6wd` is "blocked on `lor-tijy`" and does not name `lor-uxcl`. Line 57 says to drop `lor-l9a7` without the step `lor-xs1y` now has, detaching `lor-gn1w`, `lor-f86f` and `lor-4lj3` as loose items first. The items are right; fix the document when it is next touched.
