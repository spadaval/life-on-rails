# Settled Shaping Brief: Life on Rails Reset

**Date:** 2026-12-03  
**Mode:** `/shape light` (plain-text causal map)  
**Scope:** Full-system reset across connectivity, web dashboard (Tasks/Goals/Today/People/Notes), Android app & launcher, memory/skill/nightly agent loop, wall display, and dead-weight pruning.  
**Related:** [tasks-redesign-brief.md](../design/tasks-redesign-brief.md), [making-lor-useful.md](../making-lor-useful.md), [v2-product-engineering-spec.md](../v2-product-engineering-spec.md).

---

## 1. Objective

Make Life on Rails cost less energy to live with than to abandon, so it reliably closes the loop between what Sumeet intends, what actually happens, and what the agent does across his phone, desktop, wall, and memory.

## 2. Settled Direction

### Connectivity & Zero Trust Boundary (`F1`)
- **Cloudflare Tunnel + Cloudflare Access** replaces the Tailscale-only requirement for day-to-day phone and web access (Tailscale conflicts with Sumeet's work VPN, causing multi-day phone outages and broken panels; T3 Code already uses a Cloudflare tunnel, so this removes the VPN requirement across both servers):
  - **Web dashboard:** Gated by Cloudflare Access (Google SSO); LoR verifies `Cf-Access-Jwt-Assertion` on the non-loopback listener.
  - **Android app (`/device/*`):** Authenticates via Cloudflare Access Service Token (`CF-Access-Client-Id` / `CF-Access-Client-Secret`) + immediate reconnect-on-network-change so uploads and panels recover in seconds.
  - **Webhooks (future):** Selective Access Bypass on `/webhooks/*` with signature verification in LoR.
- **LAN-only route for WhatsApp backups:** `POST /device/whatsapp-backup` transfers strictly over a token-authenticated LAN-only endpoint on home Wi-Fi (avoiding Cloudflare's 100 MB request cap, cellular data burn, and sending the full WhatsApp database through Cloudflare's edge).

### Tasks, Goals & Momentum (`F2a`, `F3b`, `F4b`, `D1`)
- **Unified Goals & Projects workspace (`F2a`):** Merge `/tasks` into `/goals` around **Project Cards** (*outcome from wiki → last concrete change → one concrete next action*) plus a separate, plain **One-offs / Admin** section. Drop `/tasks` from the top-level rail. Guardrail: keep the unified view crisp and opinionated so it never bloats into a generic project manager.
- **Drop Google Tasks sync (`F3b`):** Remove `tasks_poll` and the 55 read-only "Complete it in Google Tasks" zombie items. Make LoR's own task flow good enough that there is no reason to open Google Tasks.
- **Keep one unified manual timer (`F4b`):** Consolidate the 5 duplicate timer implementations into one clean Start/Stop/Switch timer per platform as an optional fallback alongside passive inference.
- **Honest numbers over guilt (`D1`):** Remove the `Proposal → Confirm` time-tracking ceremony (`proposal` table, `confirmDay`), the complex decay scoring engine (`src/server/scoring/formulas.ts`, `score_snapshot`, `completion_weight`, `goal_mix`), and evening 1–5 metric prompts. Show plain facts: hours this week (or `"No data yet"`), last touched, non-goal categories (`Work`, `Sleep`, `Leisure`, `Admin`), and passive sensor evidence surfaced directly on habits (`Walk or work out`, `Call home`, `Message a friend`).

### Android App, Launcher & Tooling (`D3`, `D4`, `F5a`)
- **Unify the split-brain Android app (`D3`):** One visual language, one Settings screen, one Pairing flow (folding bare-token & Forget into the pairing card, removing user-facing `T3DebugScreen`), drop the `Dashboard` WebView tab, put `Needs you` (T3 + LoR) and `Today / Next actions` into the default left panel, swipe-down opens the notification shade, drop Edit mode, add **native quick capture** (`Task` / `Note to inbox` / `Ask agent`), and add `Approve`/`Deny` action buttons to T3 Live Update notifications.
- **Prune over-engineered layout machinery (`D4`):** Remove the 2D sparse wrapping grid, the Minimap panels editor, the `lor-ncpw` web layout editor, and the 4 rejected `lor-2803` design lab concept prototypes. Keep a clean 3-surface launcher (Agent/LoR left, Home pages center, Drawer up).
- **Keep `android/homecore` browser lab, slimmed down (`F5a`):** Retain fast ~15s local Compose-in-browser iteration (`android/web-dev.sh`) for Android UI work; slim its memory footprint by deleting the 4 rejected `lor-2803` concepts, concept-switcher kit, and 2D minimap, and tuning dev Gradle/Kotlin heap and webpack settings where possible.

### Memory, Skill, Nightly Loop & Kept Backbone (`D2`, `D5`, `D6`, `PR1`)
- **Close the human–agent T3 loop (`D2`):** Update `skill/SKILL.md` so non-assistant T3 threads write meaningful outcomes/milestones back to LoR; upgrade the nightly run to attribute time at the **project** level, maintain each active project's "last concrete change" and proposed next step, audit stale facts in `me` and project pages, and keep the morning brief + wall display synced at ≤60 chars (decisions auto-flagged to `Needs you`).
- **Keep Notes StarMap graph view and WhatsApp flow (`D6`):** Keep `/notes` StarMap graph view, the WhatsApp channel, and WhatsApp `crypt15` backup import (moving backup upload to the LAN-only route above).
- **Park Plaid / Money (`D5`):** Remove or park the unlinked Plaid vertical until the core loop works.
- **Run PR1 (`lor-tijy`) in parallel:** Execute the 5-day read-only passive time inference spike (`drafts/time-trial/<date>`, using phone + calendar + T3 SQLite user messages + git commits) to measure accuracy, token cost, and whether a lightweight Windows/PC heartbeat is needed.

---

## 3. Explicit No-Gos

Each no-go names its reason and the condition under which it stops holding:

1. **No VPN-only phone dependency.** *Reason:* Tailscale conflicts with Sumeet's work VPN, causing multi-day sensor silence and stalled panels. *Stops holding if:* Sumeet's work VPN conflict disappears permanently and always-on split-tunnel Tailscale runs unbroken for 30+ days.
2. **No WhatsApp `crypt15` backup uploads over Cloudflare or cellular.** *Reason:* Risks hitting Cloudflare's 100 MB request cap, burns cellular data, and sends the full WhatsApp database through a third-party TLS edge. *Stops holding if:* Backups are chunked/small and end-to-end encrypted at the application layer before leaving the phone.
3. **No `Proposal → Confirm` evening review or decayed percentage scores.** *Reason:* Zero recorded dashboard use; creates daily upkeep tax and false `0/Nh starving` guilt. *Stops holding if:* Sumeet explicitly asks for a manual review queue after living with passive inference.
4. **No read-only one-way Google Tasks import.** *Reason:* Disabled checkboxes inside LoR actively train avoidance of LoR's task UI. *Stops holding if:* Sumeet wants two-way sync to use Google Assistant/voice capture into LoR.
5. **No 2D sparse panel grid, Minimap editor, or pixel-exact web layout editor (`lor-ncpw`).** *Reason:* Consumed ~800 file changes while core LoR stayed broken, and Sumeet found the minimap unusable. *Stops holding if:* A fixed 3-surface launcher proves genuinely too restrictive after daily use on the Fold.
6. **No new speculative verticals (e.g., Plaid/Money UI, new wall screens) before the core loop is lived with.** *Reason:* "Width before depth" is why the system feels half-baked. *Stops holding if:* Phone sync, unified Goals/Projects, and the T3–LoR loop have been used daily for 2+ weeks.
7. **No completion pie charts on projects.** *Reason:* Live data shows active projects reading `5/5` or `1/1`, and discovering new tasks makes progress look like regression. *Stops holding if:* Only for strictly fixed-scope checklists with known finite items.

---

## 4. Causal Map (Final)

### Values
- `V1`: **Effortless habit formation** — near-zero daily energy so use compounds into habit.
- `V2`: **Honest, motivating clarity** — clear next action and momentum, never guilt or false failure.
- `V3`: **Human–agent continuity** — one coherent, up-to-date picture across T3, WhatsApp, phone, and web.
- `V4`: **Reachability in the moment** — guidance and capture work wherever Sumeet already looks.
- `V5`: **Low maintenance drag** — small, cohesive codebase where effort deepens what's used.

### Reality
- `R1 [ext|obs]` Executive dysfunction; hasn't crossed energy-in-to-habit threshold (`docs/v2-product-engineering-spec.md:22`).
- `R2 [ours|obs]` Tailscale VPN required for phone → LoR (`docs/v2-product-engineering-spec.md:91,541`); conflicts with work VPN (user confirmation 2026-12-03), leaving phone silent 5.5 days (`lor status` 2026-12-03) and WhatsApp backup stale since Oct 30.
- `R3 [ours|obs]` Loopback + Tailscale-only avoids public endpoints and auth code (`docs/v2-product-engineering-spec.md:57,564`).
- `R4 [ours|obs]` Desktop/PC (`legend`) has no passive sensor (`docs/v2-product-engineering-spec.md:66`); nightly scrapes T3/git/phone retrospectively.
- `R5 [ours|obs]` Decayed `%` scores + `starving` flags (`src/server/scoring/formulas.ts`; `lor graph`: 4/7 goals `0/Nh starving`); `Proposal → Confirm`, manual timers, habit check-ins, and 1–5 prompts have 0 dashboard entries (`docs/making-lor-useful.md:32`).
- `R6 [ours|obs]` `/tasks` and `/goals` split: 10/11 projects have 0 open tasks, 57/57 non-Google tasks are `via=agent`, `/tasks` wraps ~10 undated items in 14 controls + empty 440px pane (`docs/design/tasks-redesign-brief.md:20-23`).
- `R7 [ours|obs]` Google Tasks sync is one-way read-only (55 disabled-checkbox tasks, `lor status` 2026-12-03).
- `R8 [ours|obs]` Non-assistant T3 threads don't write back (`skill/SKILL.md:35-36`); `me` and project pages drift stale.
- `R9 [ours|obs]` Android is split into two UIs (Compose launcher vs. M3 tabs/settings/T3Debug), duplicate timers/settings/pairing, no native task/note create, no `lor` panel in default `layout.json` (`.atelier/missions/lor-2803/audit/launcher-panels-app.md:7,390,430-440`).
- `R10 [ours|obs]` 2D sparse grid, Minimap, Edit mode, `lor-ncpw` web editor, and 4 rejected `lor-2803` concepts absorbed ~800 file changes vs. ~40 in rest of `src/` (`docs/making-lor-useful.md:9,41`).
- `R11 [ours|obs]` Kept backbone: WhatsApp channel + WhatsApp backup import, Notes wiki + StarMap graph view, launcher search + usage-built home, TRMNL X wall display.
- `R12 [ours|obs]` Plaid/Money has 0 linked items and an unlinked standalone HTML page (`lor status`).
- `R13 [ext|inf]` Passive project-level inference (phone + T3 + git + optional PC signal) can be accurate enough to minimize manual tracking.
- `R14 [ext|inf]` Project cards with narrative momentum motivate action on dormant/dated projects without nagging.
- `R15 [ours|obs]` `android/homecore` browser lab gives ~15s local Compose UI iteration without boat builds (`.atelier/missions/lor-2803/mission.md:25,36`).

### Signed Links
- `R1 + R5`, `R2 - V4`, `R2 - V2`, `R3 + V5`, `R4 - V2`, `R5 - V1`, `R5 - V2`, `R6 - V1`, `R6 - V2`, `R7 - V1`, `R8 - V3`, `R8 - V2`, `R9 - V4`, `R9 - V5`, `R10 - V5`, `R11 + V3`, `R11 + V4`, `R12 - V5`, `R13 + V1 [inf]`, `R14 + V2 [inf]`, `R15 + V5`.

---

## 5. Recommended Phased Execution Order

1. **Parallel Spike — `PR1` ([lor-tijy](../../.atelier/items/lor-tijy/item.md)):** Run the 5-day read-only passive time inference trial right away so its numbers inform Phase 3.
2. **Phase 1 — Connectivity & Pruning:**
   - Set up Cloudflare Tunnel + Cloudflare Access (web SSO + Android Service Token) + LAN-only token-authenticated endpoint for WhatsApp `crypt15` backup + Android reconnect-on-network-change.
   - Prune dead weight: drop Google Tasks sync, `Proposal → Confirm` ceremony, decay scoring engine, Plaid Money, 2D sparse grid / Minimap / `lor-ncpw` web editor, and the 4 rejected `lor-2803` concepts (slimming `homecore`).
3. **Phase 2 — Unified Goals & Projects + Honest Today:**
   - Merge `/tasks` into `/goals` around Project Cards (wiki outcome + last concrete change + one next action) + One-offs/Admin lane; strip old `/tasks` chrome.
   - Make Today honest ("No data yet", non-goal categories, passive sensor evidence on habits, one unified timer).
4. **Phase 3 — Human–Agent Loop & Unified Android:**
   - Close the T3/skill/nightly loop (informed by `PR1`: project-level attribution, stale-fact audit, ≤60-char brief/wall sync + optional wall middle-tap done).
   - Unify the Android app & 3-surface launcher (one Settings/Pairing, default left panel with LoR content, native quick capture, swipe-down = shade, Live Update Approve/Deny buttons).
