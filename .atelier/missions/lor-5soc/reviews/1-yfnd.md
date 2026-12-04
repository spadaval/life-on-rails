---
schema: atelier.review
schema_version: 3
round: 1
commit: c86922d790770934c7d9cadb4007aa7e0df51cf7
reviewers:
- thread:delegated-task:command%3Amcp%3Af784906c-c0af-46e5-b8b7-7c4eca019190%3Adelegate-task%3Ae21d2b5f-d409-4a86-8c11-773e2e129678
model: claude-fable-5-2
verdict: changes
created_at: 2026-12-04T05:06:20.608023396Z
---

## Summary

<!-- What you checked and how, and what you could not check. -->

I read the mission, `architecture.md`, all nine items and the settled brief `docs/shaping/lor-reset.md`, and checked the plan's claims against the code at c86922d: `scripts/serve.mjs`, `src/server/attribution/blocks.ts`, `src/server/today.ts`, `src/server/jobs/`, `src/db/schema.ts`, `src/db/pages/agent.md`, `runner/nightly.sh`, `skill/SKILL.md`, the phone's `net/`, `collect/` and `live/` code, and the open items of missions lor-2803 and lor-ncpw. I ran no tests and built nothing: this is a plan. I did not check Cloudflare's behaviour against its documentation (finding 7 says where that matters), and I did not read the other reviewer's file.

The plan covers the brief's direction and its no-gos, and the pruning items name real files. Six things need fixing before work starts: one opens a hole in the new boundary, one leaves the phone silent until the end of the mission, and the rest are outcomes with no stated source or no check.

## Finding 1: The Tailscale fallback lets a request through the tunnel skip the Cloudflare check
Recommendation: fix now
`architecture.md` section 1 puts three ways in on one listener, `127.0.0.1:3848`: the Access JWT, the Service Token, and "Tailscale fallback: if `Tailscale-User-Login` matches". `lor-j3py` repeats it ("retaining `Tailscale-User-Login` fallback when `LOR_OWNER_LOGIN` is set"), and `lor-60nm` points the tunnel at the same port. Today that header is trustworthy only because `tailscale serve` is the single thing in front of the port and it sets the header itself (`scripts/serve.mjs:66-71`). `cloudflared` passes client headers through. Once both proxies feed one port, any request that reaches the tunnel with `Tailscale-User-Login: <owner>` is accepted with no JWT, so LoR's own verification, the point of the item, adds nothing. Concretely: whoever holds the phone's Service Token gets the whole web UI by adding one header, which defeats the scoping to `/device/*` and `/ingest` that the same section calls least privilege; so does any later Access bypass such as the planned `/webhooks/*`.

The plan needs to say how the two paths stay apart, and `phase1-connectivity` needs a test for it. The simplest shape is a listener each: `tailscale serve` keeps `:3848` with today's check, and the tunnel gets a port of its own that accepts only Cloudflare credentials. The transition then ends by deleting a listener.

## Finding 2: The live cutover waits for the end of Phase 3, so the phone stays silent for the whole mission
Recommendation: fix now
`lor-60nm` is blocked by `lor-0mxp`, which is blocked by `lor-8lf8`, `lor-xs1y` and `lor-rn0a`. So the tunnel, the env values and a build on the Fold arrive only after the Android unification, the last item of the last phase. The brief puts "Set up Cloudflare Tunnel + Cloudflare Access" first in Phase 1 (`docs/shaping/lor-reset.md:91`), because the phone's silence is the most expensive fault (R2: 5.5 days silent, WhatsApp backup stale since 30 October). Two things follow from the plan's order. Sumeet lives with the fault through Phases 2 and 3. And Phase 3's nightly attribution, and Phase 2's passive habit evidence, are built and judged with little or no phone data.

It also leaves a gap: `lor-j3py` makes `:3848` refuse `/device/whatsapp-backup` the moment it deploys, while the LAN listener stays off until `LOR_LAN_BACKUP_BIND` is set in `lor-60nm`.

Split `lor-60nm`. A Phase 1 cutover, blocked by `lor-j3py` and `lor-8lf8` only: tunnel, Access app, env, deploy, and the `lor-8lf8` build on the Fold with its settings entered on the existing Settings screen (so `lor-8lf8` must put the four new fields there, which its Scope currently leaves to `lor-0mxp`). A later install of the unified app after `lor-0mxp`. The mission should also say who deploys `lor-web` as Phase 1 and 2 items merge; `lor-60nm` lists the restart as human work, and nothing else mentions a deploy.

## Finding 3: Phase 2's numbers have no stated source once confirmation is gone
Recommendation: fix now
The Outcome promises "hours this week (or No data yet)" and "non-goal categories (`Work`, `Sleep`, `Leisure`, `Admin`)". The plan does not say what makes an hour count, and the code does not answer it.

- Hours. Today a block counts only when it has a `commitment`, and a commitment is made by accepting a proposal: `confirmDay`, an auto-apply calendar rule (`applyAutoRules`, `src/server/attribution/blocks.ts:495`), or the owner's own edit. Even a manual timer only makes a pending proposal when it stops (`blocks.ts:92`). `lor-00gq` removes `confirmDay` and "proposal accept/reject UI", keeps `commitment`, and says hours come from "`commitment` (`kind = 'time_spent'`) / `time_block`", which names both tables and chooses neither. The brief records that confirmation has zero use, so if hours stay commitment-only, every goal reads "No data yet" until something else commits; if they come from uncommitted blocks, AGENTS.md's rule "Scoring reads commitments only" is being reversed and should be said so. The `proposal` table is also how a suggested label is stored on a block and how the timer's state machine works, so "remove Proposal → Confirm" needs a line on what stays.
- Categories. Nothing in `src/db/schema.ts` or `src/server/` holds `Work`, `Sleep`, `Leisure` or `Admin`; intent types are goal, project, habit, task and metric. The plan does not say what a category is (an intent, a label on a block), what assigns one to a span, or which item adds it; `lor-syp7`'s Scope has no schema or migration. `lor-tijy`'s trial uses a different list (Work, Sleep, Leisure, Chores and admin, Travel).

State the rule for which time counts (for example: a stopped timer commits at once, a rule-labelled calendar block commits, the nightly commits as the agent, nothing else counts), what a category is and what fills it, and put it in `lor-00gq` and `lor-syp7`. Without it `phase2-web` can pass on a Today that shows "No data yet" everywhere.

## Finding 4: The nightly half of Phase 3 points at the wrong files and has no check
Recommendation: fix now
- `lor-i6wd` puts the nightly work in "Nightly runner prompts/scripts (`runner/`)". `runner/nightly.sh` is nine lines that start a thread saying "Do your nightly run as described on your `agent` page". The behaviour lives in `src/db/pages/agent.md` (seeded by `src/db/seed.ts:13`) and in the live `agent` page in the database, neither of which is in the item's Scope. That page also says "A nightly run never edits `agent`, `me` or `messaging-rules`" (line 44), which the stale-fact audit of `me` has to square with: report, or edit.
- `phase3-loop-and-android` says `pnpm test` "proves ... updated skill/nightly contracts". A unit test cannot show that a prompt makes the nightly attribute time by project or keep a project's last change current. Name the check (one nightly run against the test server's demo data, with its writes read back), or list it under "Not proven at code-merge time".
- Two items disagree about "last concrete change". `lor-rn0a` derives it on read (latest done task, time, or wiki update). `lor-i6wd` has the nightly "update each active project's last concrete change and proposed next action". The plan does not say where the nightly writes these, or whether the card shows the derived value, the written one, or both. The same goes for project-level time: finding 3's rule decides whether the nightly writes commitments.
- `lor-i6wd` takes `lor-tijy`'s results "if available". That spike exists to say whether this attribution is accurate and cheap enough to build (`lor-tijy` Goal), and `lor-uxcl` is Sumeet's reading of it. Block `lor-i6wd` on them, or say what the item builds if the answer is no.
- `src/shared/brief.ts` does not exist, though `architecture.md` calls itself codebase-verified and `lor-i6wd` lists the file. The brief's lead is `splitBrief` in `src/components/format.ts`, tested by `tests/shared/brief.test.ts`.

## Finding 5: Two open missions and a dozen startable items still plan the work this mission deletes
Recommendation: fix now
The plan removes the Minimap, the 2D grid, Edit mode and the rejected concepts, and its no-gos name the `lor-ncpw` web editor, but nothing closes the work that builds them. Mission lor-ncpw ("Edit home from LoR's web") is `ready` with `lor-dkut` and `lor-pmzz` ready and four drafts. Mission lor-2803 is in progress with a lead, and `lor-q165` is held by a thread with changes requested. Outside missions, `atelier status` offers `lor-3ilp` (bring lor-ncpw's plan up to date), `lor-dx87` (any free cell of home's grid), and needs-human items `lor-92o7` (the minimap and the layout lock) and `lor-4v7x` (the split editor). An agent that runs `atelier status` tomorrow is told it can start them. The brief's No-Go 5 also removes the lor-ncpw editor, which the Outcome's Phase 1 list leaves out; there is no editor code in `src/` yet, so the removal is these plans.

Add a planning step, or a first line in `lor-xs1y`: drop mission lor-ncpw and its items, close or drop lor-2803 with its lead told, and drop or rewrite the loose items that contradict the reset. Name them in the mission so the list is reviewed.

## Finding 6: `lor-0mxp` is seven features in one item, and "one visual language" has no check
Recommendation: fix now
`lor-0mxp` removes two screens, merges two Settings screens and the pairing flow, fills the default left panel, adds the shade swipe, adds three kinds of native capture, consolidates the timer across tile, screen and panel, and adds notification actions wired to T3. Each is separately checkable on the emulator and touches different code (`ui/`, `home/`, `quicksend/`, `tile/`, `live/`, `homecore`). As one item it gets one review and one verdict, and a fault in any part holds the rest. The Outcome's "one visual language" appears in no Done when line and in no criterion, so nobody can say it is met.

Split it along those lines (settings and pairing with the two removals; the left panel, capture and shade; the timer; Live Update actions), and either give "one visual language" a check (named screens compared against `DESIGN.md` in emulator screenshots) or take the phrase out of the Outcome.

## Finding 7: The Service Token check may not match what Cloudflare sends to the origin
Recommendation: defer
For `lor-j3py`. The plan has LoR hold the token's secret and compare `CF-Access-Client-Id` and `CF-Access-Client-Secret` itself. As I understand Cloudflare Access, a request admitted by a Service Token also reaches the origin with a `Cf-Access-Jwt-Assertion`, whose `common_name` is the client id and which carries no email. If so, verifying that JWT is the sturdier check: LoR needs no copy of the secret and does not depend on Cloudflare forwarding the secret header. I did not confirm this against Cloudflare's documentation. The implementer should, before writing tests against a made-up request shape, and note that the plan's `email === LOR_OWNER_LOGIN` rule must not be what a service JWT is judged by.

## Finding 8: "Home Wi-Fi only" is checked as "unmetered Wi-Fi", over plain HTTP
Recommendation: defer
For `lor-8lf8` and `lor-j3py`. The Outcome says the backup goes "on home Wi-Fi only". The item checks for an unmetered Wi-Fi network, which any office or café network is. On such a network the phone would send `Authorization: Bearer <token>` to whatever host answers at the configured LAN address. The LAN listener is plain HTTP, and the app's manifest has no cleartext or network-security setting, so on a current target SDK the upload is refused until one is added, scoped to that host. The item should say how the phone knows it is at home (the server answering a keyed probe is enough) and add the cleartext exception for that one address.

## Finding 9: Documents and check tools the items change but do not list
Recommendation: defer
For `lor-j3py`, `lor-00gq`, `lor-xs1y` and `lor-rn0a`.
- AGENTS.md describes the `:3848` listener as Tailscale-only, lists "Nothing else" for the home network, and has rules about scoring and the lab that these items change. No item lists AGENTS.md; `android/homecore/STATES.md` is the same for `lor-xs1y`.
- `lor-rn0a` removes `/tasks`, but `scripts/ui-check.mjs` has a `tasks` flow (line 98) and the verify skill a `tasks` feature. `phase2-web` relies on `verify.mjs` to confirm Project Cards and the One-offs lane, which means new checks in those files; they are in no item's Scope.
- `lor-00gq` removes `lor confirm` from the CLI, while `skill/SKILL.md:270` and the `agent` page go on teaching it until `lor-i6wd` in Phase 3. The item that removes a command should remove its teaching.
- The brief also names `completion_weight` and `goal_mix` for removal; they live in `src/server/intents.ts` and `src/db/schema.ts`, which `lor-00gq` does not mention. Columns can stay under the no-drop rule, but the item should say the code stops using them.
