# Architecture Contracts — Life on Rails Reset (`lor-5soc`)

Codebase-verified contracts across Phases 1–3. Living document: update on backlog branches as items land.

## 1. Connectivity & Zero Trust Boundary (`lor-j3py`, `lor-8lf8`)

### Server listeners (`scripts/serve.mjs`, `src/server/env.ts`)
- **Loopback (`LOR_BIND:LOR_PORT`, default `127.0.0.1:3847`):** Unchanged; serves UI, `/api/v1`, `/health`, `/lab/`. `/api/` remains loopback-only.
- **External / Access listener (`127.0.0.1:LOR_SERVE_PORT`, default `3848`):**
  - Serves UI, `/device/*` (except `/device/whatsapp-backup`), `/ingest`, `/lab/`. Never serves `/api/*`.
  - **Refuses `/device/whatsapp-backup` with `403`** unconditionally so WhatsApp `crypt15` databases never traverse Cloudflare's edge.
  - Authentication accepts any configured valid identity:
    1. **Cloudflare Access Web JWT:** When `LOR_CF_ACCESS_TEAM` and `LOR_CF_ACCESS_AUD` are set, verifies `Cf-Access-Jwt-Assertion` header (RS256 against `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs` JWKS, cached in-memory with key-rotation refresh, verifying `aud`, `iss`, `exp`, `nbf`, and `email === LOR_OWNER_LOGIN` when `LOR_OWNER_LOGIN` is set).
    2. **Cloudflare Access Service Token (Android `/device/*` and `/ingest`):** When `LOR_CF_ACCESS_SERVICE_ID` and `LOR_CF_ACCESS_SERVICE_SECRET` are set, verifies constant-time match of `CF-Access-Client-Id` and `CF-Access-Client-Secret` headers on `/device/*` and `/ingest` (never granting web UI access on service token alone unless desired; scoping service token to `/device/*` and `/ingest` keeps least privilege).
    3. **Tailscale fallback (transitional):** If `LOR_OWNER_LOGIN` is set and `Tailscale-User-Login` matches (loopback proxy from `tailscale serve`), still accepted until Sumeet retires Tailscale Serve.
    4. **Future webhooks:** Placeholder hook point for `/webhooks/*` bypass with signature verification (no unauthenticated bypass added until a webhook exists).
- **LAN-only WhatsApp backup listener (`LOR_LAN_BACKUP_BIND:LOR_LAN_BACKUP_PORT`, default port `3850`, off when `LOR_LAN_BACKUP_BIND` is unset):**
  - Accepts **only** `POST /device/whatsapp-backup` (everything else returns `404`).
  - Requires `Authorization: Bearer <LOR_LAN_BACKUP_TOKEN>` (constant-time compare; `401`/`403` when missing or wrong, and listener refuses to start if `LOR_LAN_BACKUP_BIND` is set without `LOR_LAN_BACKUP_TOKEN`).
  - Forwards directly to `app.fetch` for `/device/whatsapp-backup` without Cloudflare's 100 MB cap.

### Android client (`android/app/src/main/java/com/spadaval/lor/`)
- `Prefs`: adds `cfAccessClientId`, `cfAccessClientSecret`, `whatsappBackupUrl`, `whatsappBackupToken`.
- `LorClient`:
  - Attaches `CF-Access-Client-Id` and `CF-Access-Client-Secret` headers on every request when non-blank.
  - `uploadWhatsappBackup` uses `whatsappBackupUrl` + `Authorization: Bearer <whatsappBackupToken>` (never falls back to the Cloudflare `baseUrl`; returns a clear status if LAN URL/token is not configured or network is metered/not Wi-Fi).
  - Error descriptions (`LorClient.refusal` / `LorClient.describe`) stop assuming Tailscale-only ("LoR didn't answer. Check network or Cloudflare Access credentials.").
- Network change reconnect:
  - Registers a `ConnectivityManager.NetworkCallback` in `Application` (`LorApp`) that triggers an immediate `SyncWorker` one-shot flush and notifies `LorPanel` / `T3Connection` to reconnect on `onAvailable` / `onCapabilitiesChanged` (debounced so rapid flaps don't storm).

## 2. Server & Web Pruning (`lor-00gq`)

- **Google Tasks (`tasks_poll`):** Remove `src/server/google/tasksSync.ts`, `googleTasks` from `src/server/google/client.ts`, `tasks_poll` from `src/server/jobs/registry.ts`, `LOR_TASKS_POLL_S` from `src/server/env.ts`, and read-only `google_task_id` disabled-checkbox UI. Archive or hide existing imported `google_task_id IS NOT NULL` tasks without deleting user-created tasks.
- **`Proposal → Confirm` & 1–5 prompts:** Remove `confirmDay`, proposal-creation from `src/server/jobs/overnight.ts`, proposal UI/endpoints, and evening 1–5 metric prompts from Today. Keep `time_block` and `commitment` (and `recategorizeBlock` / `uncommitBlock`) intact.
- **Decay scoring engine:** Remove `src/server/scoring/formulas.ts`, `src/server/scoring/recompute.ts`, `score_tick` job (keep `wakeSnoozed` on a lightweight hourly/daily tick!), `score_snapshot` writes, and `starving` badges. Replace score reads with a simple weekly-hours query over `commitment` (`kind = 'time_spent'`) / `time_block`.
- **Plaid / Money:** Remove `src/server/money/`, `src/routes/plaid/`, `money_sync` job from `registry.ts`, Plaid env vars from `env.ts` and status cockpit, and `tests/db/money.test.ts`.
- **Schema safety:** Do NOT drop historical Postgres tables (`proposal`, `score_snapshot`, `money_*`) in migrations during Phase 1 unless empty/safe; stop reading/writing them in app code first to respect Authority (no destructive data loss).

## 3. Launcher & Lab Pruning (`lor-xs1y`)

- **Rejected `lor-2803` concepts:** Remove `prototype/dashboard/`, `docs/design/lab/compare/`, and the concept-switcher / `KitSheet.kt` concept variants from `android/homecore` and `scripts/lab/publish.sh`.
- **2D sparse grid / Minimap / Edit mode:** Remove `Minimap.kt`, `HomeEdit.kt`, `WidgetEdit.kt`, and 2D multi-axis grid wrapping from `android/homecore` and `android/app`. Simplify `Layout.kt` / `HomeScreen.kt` to a clean 3-surface horizontal pager/layout: Left (Agent/LoR), Center (Home pages), Up (App Drawer).
- **Slimmed `homecore` browser lab:** Keep `android/web-dev.sh`, `android/homecore` WasmJs target, `scripts/lab/publish.sh` (serving `phone` + `shots`), and `:homecore:wasmJsNodeTest`; tune `android/gradle.properties` heap settings for low memory footprint.

## 4. Phase 2 — Unified Goals & Projects + Honest Today (`lor-rn0a`, `lor-syp7`)

- **Unified `/goals` (`lor-rn0a`):**
  - Top-level rail (`src/routes/__root.tsx`): remove `Tasks`; keep `Today`, `Goals`, `People`, `Notes`, `Status` (or `Search`). `/tasks` redirects to `/goals` so old bookmarks don't 404.
  - **Project Cards:** Each active project under its Goal displays: (1) outcome summary from its linked wiki `page` (if any), (2) last concrete change (latest done task, recent time/commit, or wiki update), (3) one concrete next action (first active task, with quick-complete and inline "+ Next action"), and plain hours this week (or `"No data yet"`). No completion pie charts.
  - **One-offs / Admin lane:** Plain list for tasks with no project parent (plus calm `Needs you` / `With the agent` sections, `Reset Visibility`, and global `q` quick-add modal). No 14-control filter bar or empty 440px right inspector.
- **Honest Today (`lor-syp7`):**
  - Show plain weekly hours per goal/project, or `"No data yet"` when zero time was recorded.
  - Include non-goal categories (`Work`, `Sleep`, `Leisure`, `Admin`) in Today's time breakdown so uncategorized/non-goal time doesn't look like failure.
  - Surface passive sensor evidence directly on habits (`steps` for movement/walk, `call` for calling home, `sms`/`whatsapp` for messaging a friend).
  - Consolidate manual timer UI on web into one clean Start/Stop/Switch bar.

## 5. Phase 3 — Human–Agent Loop & Unified Android (`lor-i6wd`, `lor-0mxp`)

- **Agent loop & wall (`lor-i6wd`):**
  - Update `skill/SKILL.md`: non-assistant T3 threads write outcomes/milestones back to LoR (via `lor page` / `lor task` / project updates).
  - Nightly runner (`runner/`): attribute time at project level (incorporating `lor-tijy` findings if merged), update each active project's last concrete change + proposed next step, audit stale facts in `me` and project wiki pages.
  - Morning brief & TRMNL X wall (`src/server/trmnl/frame.ts`, `src/shared/brief.ts`): enforce ≤60-char one-thing line synced between brief and wall, and auto-flag brief decisions to `Needs you` without duplicate WhatsApp pings.
- **Unified Android (`lor-0mxp`):**
  - Remove `DashboardScreen.kt` (WebView tab) and user-facing `T3DebugScreen.kt`.
  - Unify `SettingsScreen.kt` and `HomeSettingsActivity.kt` into one Settings screen + one Pairing card (folding bare-token and Forget into it).
  - Default left panel renders LoR content (`Needs you` combining T3 + LoR, plus `Today / Next actions`) out of the box.
  - Swipe-down on Home opens the Android notification shade.
  - Native quick capture (`Task` / `Note to inbox` / `Ask agent`) wired to `/device/task` / `/device/capture`.
  - Consolidate Android manual timer (Tile + Screen + Panel) around one shared Start/Stop/Switch flow.
  - Add `Approve` / `Deny` action buttons to T3 Live Update notifications.
