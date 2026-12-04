# Architecture Contracts — Life on Rails Reset (`lor-5soc`)

Codebase-verified contracts across Phases 1–3. Living document: update on backlog branches as items land.

## 1. Connectivity & Zero Trust Boundary (`lor-j3py`, `lor-8lf8`)

### Separate fail-closed listeners (`scripts/serve.mjs`, `src/server/access.ts`, `src/server/env.ts`)
- **Loopback (`LOR_BIND:LOR_PORT`, default `127.0.0.1:3847`):** Unchanged; serves UI, `/api/v1`, `/health`, `/lab/`. `/api/` remains loopback-only.
- **Tailscale Serve listener (`127.0.0.1:LOR_SERVE_PORT`, default `3848`, active when `LOR_OWNER_LOGIN` is set):**
  - Bound exclusively for `tailscale serve` during transition.
  - Accepts **only** `Tailscale-User-Login === LOR_OWNER_LOGIN` (never trusts Cloudflare headers). Blocks `/api/*` (`404`).
  - Transition ends by unsetting/retiring Tailscale Serve once Cloudflare Tunnel is live (`lor-60nm`).
- **Cloudflare Tunnel listener (`127.0.0.1:LOR_CF_PORT`, default `3851`, active when `LOR_CF_ACCESS_TEAM` and `LOR_CF_ACCESS_AUD` are set):**
  - Bound exclusively for `cloudflared`. **Never** trusts `Tailscale-User-Login`.
  - Blocks `/api/*` (`404`) and unconditionally refuses `/device/whatsapp-backup` (`403`) so WhatsApp `crypt15` databases never traverse Cloudflare's edge.
  - Verifies Cloudflare Access's signed `Cf-Access-Jwt-Assertion` RS256 JWT against `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs` JWKS (in-memory key cache with rotation refresh on unknown `kid`; verifies RS256 signature, `aud`, `iss`, `exp`, `nbf`):
    - **Owner user JWT** (`email` matches `LOR_OWNER_LOGIN`): allowed on web UI, `/lab/`, `/device/*` (except `/device/whatsapp-backup`), and `/ingest`.
    - **Android Service Token JWT** (no `email`; `common_name` matches `LOR_CF_ACCESS_SERVICE_ID` when configured): allowed **only** on `/device/*` (except `/device/whatsapp-backup`) and `/ingest`. **Strictly refused (`403`)** on web UI and `/lab/`. Origin does not need to store `CF-Access-Client-Secret`.
- **LAN-only WhatsApp backup listener (`LOR_LAN_BACKUP_BIND:LOR_LAN_BACKUP_PORT`, default `3850`, off when `LOR_LAN_BACKUP_BIND` is unset):**
  - Refuses to bind if `LOR_LAN_BACKUP_TOKEN` is unset.
  - Routes **only**:
    - `GET /device/whatsapp-backup/health` (unauthenticated preflight returning `{ ok: true, service: "lor-lan-backup", server_id }` where `server_id` is a non-secret SHA-256 prefix of `LOR_LAN_BACKUP_SERVER_ID` or `LOR_LAN_BACKUP_TOKEN` so the phone verifies it is on home Wi-Fi talking to LoR before sending credentials or backup bytes).
    - `POST /device/whatsapp-backup` requiring `Authorization: Bearer <LOR_LAN_BACKUP_TOKEN>` (constant-time compare; `401`/`403` otherwise), forwarding directly to `app.fetch` without Cloudflare's 100 MB limit.
    - All other paths return `404`.

### Android client (`android/app/src/main/java/com/spadaval/lor/`)
- `Prefs` stores `cfAccessClientId`, `cfAccessClientSecret`, `whatsappBackupUrl`, `whatsappBackupToken`, and `whatsappBackupServerId`. `lor-8lf8` exposes these on the existing `SettingsScreen.kt` so Phase 1 live cutover (`lor-60nm`) works immediately.
- `LorClient`:
  - Sends `CF-Access-Client-Id` and `CF-Access-Client-Secret` **only** on requests to `baseUrl` (never to `whatsappBackupUrl`).
  - `uploadWhatsappBackup` requires: (1) configured `whatsappBackupUrl` on a private RFC1918/link-local host different from `baseUrl`'s host, plus `whatsappBackupToken` and `whatsappBackupServerId`; (2) active `TRANSPORT_WIFI` `Network` that is unmetered (`NET_CAPABILITY_NOT_METERED`); (3) binding connections directly to that Wi-Fi `Network` (`network.openConnection(url)`) so mid-transfer failover to cellular cannot route backup bytes over cellular; (4) an unauthenticated preflight `GET <whatsappBackupUrl>/device/whatsapp-backup/health` over that bound Wi-Fi `Network` returning `{ ok: true, service: "lor-lan-backup", server_id == prefs.whatsappBackupServerId }` BEFORE ever sending `Authorization: Bearer <token>` or backup bytes.
  - `android/app/src/main/res/xml/network_security_config.xml` permits cleartext HTTP only for private LAN IP ranges / local backup host, never for public Cloudflare endpoints.
  - `ConnectivityManager.NetworkCallback` (debounced) registered at app startup triggers immediate `SyncWorker` upload and notifies `LorPanel` / `T3Connection` to reconnect on network recovery.

## 2. Server & Web Pruning and Direct Commitment Rules (`lor-00gq`, `lor-syp7`)

- **What commits time (no `Proposal → Confirm`):**
  - `commitment (kind = 'time_spent')` remains the single source of truth for counted hours (`AGENTS.md`).
  - Direct writers of `commitment (kind = 'time_spent')`:
    1. `stopRunningBlock` commits immediately when duration ≥ 60 s (instead of creating a pending proposal).
    2. `recategorizeBlock` (owner edit in UI or `lor recategorize` from the nightly agent) commits immediately.
    3. `applyAutoRules` (`attribution_rule` with `auto_apply = true`) commits calendar/activity fill after the block ends.
  - Unlabelled calendar/phone/place fill blocks remain uncommitted `time_block` rows (shown grey on Today, never counted toward goal/category hours until labelled).
- **Removed dead weight (`lor-00gq`):**
  - Google Tasks: delete `src/server/google/tasksSync.ts`, `googleTasks`, `tasks_poll`, `LOR_TASKS_POLL_S`, read-only `google_task_id` UI; hide/archive legacy imported `google_task_id IS NOT NULL` tasks without deleting user-created tasks.
  - `Proposal → Confirm`: remove `confirmDay`, proposal creation in `src/server/jobs/overnight.ts`, proposal UI/endpoints, evening 1–5 metric prompts, `lor confirm` from `cli/lor.mjs` and `skill/SKILL.md`.
  - Decay scoring: delete `src/server/scoring/formulas.ts`, `src/server/scoring/recompute.ts`, `score_tick` score computation, `score_snapshot` writes, `starving` badges, and code usage of `completion_weight` / `goal_mix`. Keep `wakeSnoozed` running on a lightweight hourly job.
  - Plaid/Money: delete `src/server/money/`, `src/routes/plaid/`, `money_sync`, Plaid env/status wiring, `tests/db/money.test.ts`.
  - Historical Postgres tables (`proposal`, `score_snapshot`, `money_*`) are not `DROP TABLE`d in Phase 1 to prevent data loss.
- **Non-goal categories (`lor-syp7`):**
  - Seed `Work`, `Sleep`, `Leisure`, `Admin` as system intents in `src/db/seed.ts` (`NON_GOAL_CATEGORIES`, `system = true`, `type = 'task'`, alongside `Uncategorized` and `Meetings`). Any `time_block` / `commitment` (manual timer, rule, or nightly `lor recategorize`) can target them; Today displays them in a non-goal breakdown while `/goals` excludes system intents from Goals.

## 3. Launcher & Lab Pruning (`lor-xs1y`)

- Delete rejected `lor-2803` concepts: `prototype/dashboard/`, `docs/design/lab/compare/`, and concept-switcher / `KitSheet` variants in `android/homecore`; update `scripts/lab/publish.sh`, `AGENTS.md`, and `android/homecore/STATES.md`.
- Delete 2D sparse wrapping grid, `Minimap.kt`, `HomeEdit.kt`, `WidgetEdit.kt` from `android/homecore` and `android/app`, simplifying Home to a 3-surface layout (Agent/LoR left, Home pages center, Drawer up).
- Keep and slim `android/homecore` browser lab (`android/web-dev.sh`, WasmJs target, `:homecore:wasmJsNodeTest`, tuned `android/gradle.properties`).
- Retire conflicting Atelier records on a backlog branch: drop `lor-ncpw` (+ its items) and `lor-l9a7`; close/drop `lor-2803` (reconciling `lor-q165`); drop conflicting loose items (`lor-3ilp`, `lor-dx87`, `lor-qsi6`, `lor-92o7`, `lor-4v7x`, `lor-lqj0`, `lor-cpsb`, `lor-c8zb`, `lor-tr2s`, `lor-4rdv`).

## 4. Phase 2 — Unified `/goals` & Project Card Contract (`lor-rn0a`, `lor-syp7`)

- **Project Card storage & read contract (shared by `lor-rn0a` and `lor-i6wd`):**
  - Additive Drizzle migration on `intent`: nullable `last_change_summary text`, `last_change_at timestamptz`, `next_step_summary text`.
  - Editable via API/CLI (`lor intent set <id> --last-change "..." --next-step "..."`) and UI.
  - `/goals` Project Card displays: (1) wiki outcome (first paragraph of linked `page`, if any), (2) `last_change_summary` when set, else fallback to latest done task or recent committed block, (3) `next_step_summary` when set, else top active child task (with quick-complete + inline add), and (4) committed hours this week (or `"No data yet"`). No completion pie charts.
  - Top-level rail (`src/routes/__root.tsx`) removes `/tasks`; `/tasks` redirects to `/goals`. Update `scripts/ui-check.mjs` and `.claude/skills/verify-lor/` accordingly.

## 5. Phase 3 — Agent Loop, Wall Sync & Unified Android (`lor-i6wd`, `lor-0mxp`, `lor-b16x`, `lor-kd3j`)

- **Agent loop & wall (`lor-i6wd`, blocked on `lor-tijy`):**
  - `skill/SKILL.md`: non-assistant T3 threads write outcomes/milestones back to LoR (`lor intent set --last-change ... --next-step ...`, `lor page`, `lor done`).
  - `src/db/pages/agent.md` (source of truth for nightly instructions, seeded by `src/db/seed.ts`): attribute time at the project level (informed by `lor-tijy`), update each active project's `last_change_summary` / `next_step_summary`, and audit stale facts in `me` and project pages (reporting suspected stale facts in `me` quietly in the morning brief / `Needs you` without violating line 44's no-edit rule on `me`).
  - `src/components/format.ts` (`splitBrief`) + `src/server/trmnl/frame.ts`: enforce ≤60-char one-thing line synced between morning brief and TRMNL X wall, and auto-flag brief decisions to `Needs you` with no duplicate WhatsApp flag messages.
- **Unified Android (split into 3 items, verified against `DESIGN.md` tokens):**
  - `lor-0mxp`: drop `DashboardScreen.kt` & `T3DebugScreen.kt`, merge `SettingsScreen` + `HomeSettingsActivity` into one Settings screen with one Pairing card, consolidate manual timer (Tile + Screen + Panel).
  - `lor-b16x`: default left panel populated with `Needs you` (T3 + LoR) + `Today / Next actions`, swipe-down opens notification shade, native quick capture (`Task` / `Note to inbox` / `Ask agent`).
  - `lor-kd3j`: T3 Live Update notification `Approve` / `Deny` action buttons wired to T3 RPC.
