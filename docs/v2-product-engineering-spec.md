# Life on Rails v2: design and state of the build

| | |
| --- | --- |
| **Owner** | Sumeet Padavala |
| **Rewritten** | 2026-10-14, as one description of the current design; updated the same day as it was built |
| **Repo** | `/home/supadava/projects/life-on-rails` |
| **Runs on** | `buildbot` (Ubuntu 26.04, headless, Tailscale `buildbot.tail47515a.ts.net`) |
| **State** | Running on `buildbot`. On 2026-10-31 the pieces were joined into one persistent agent: a WhatsApp channel, a morning brief, time labelled by inference, and a work queue. See "State of the build". |

This is a personal project on one box with one user. There is no staged rollout. Work is tracked in Atelier, and a non-trivial change reaches `main` after review by a fresh agent (`AGENTS.md`, "How work lands"); Sumeet reviews after merge. The earlier, much longer spec (history, superseded decisions, the 2023 post-mortem) is not carried here; the v1 text is in git at `e050ace`.

---

## What it is

Life on Rails (LoR) closes the loop between what the owner intends and what the owner actually does. It has two jobs:

1. **A time tracker that knows intent.** It replaces Toggl. It knows the calendar, the goals, and how many hours each goal got this week. The agent works out where the time went from what was recorded; nobody is asked to account for it, and the dashboard is where a wrong guess gets fixed.
2. **The memory, senses and voice of a persistent personal agent.** An assistant reads and writes LoR through a `lor` CLI: a wiki of what it knows, the owner's tasks and goals, the people in the owner's life, and a record of what happened. LoR notices things (calendar, contacts, mail arriving, phone activity), holds mail until the agent's mail run takes it, and carries the WhatsApp channel the owner and the agent reach each other on.

The owner has executive dysfunction, so the system must cost less to keep up than to abandon. That drives the product rules below.

## Who is who

- **T3 Code** is the engine of the conversation: threads, models, tools, delegation. It runs on this box like Postgres does, so LoR may call it directly and plans no fallback for its absence.
- **The channel** connects the LoR Assistant inbox and optional WhatsApp backup to a long-running T3 conversation. The app and dashboard are the primary place to read and reply.
- **The runner** (`runner/`, systemd timers) starts the brief, nightly and queued work as T3 threads and mail through headless Codex. All four use GPT-6.3 Astra, set in `runner/model.sh`.
- **LoR** is what the agent knows, the owner's dashboard, the senses, and the channel. It records, shows, notices, and decides by fixed rules when mail is ready. It may start agent work through T3 and make one-shot model calls with no tools whose output is data (none yet; add one when a screen has to wait for an answer). It never holds an agent loop, acts on anything itself, or approves anything. It writes one message to the owner by itself, when the phone has stopped reporting; every other message is the agent's.
- **The agent** is a role, not a program: any session (a T3 thread or a headless run) that has the skills and has run `lor context`. Its standing instructions are the `agent` wiki page, served by `lor context`.
- **The phone app** (`android/`) is the owner's home screen as well as LoR's sensor. It speaks a small part of T3's WebSocket protocol directly and reads LoR's `/device/*`. Two pages sit left of Home (lor-r36x). Agent leads with T3 requests, separates failed turns from decisions and shows work delegated in LoR. The owner can deny a T3 request or answer a question here. Approval happens in T3. My Day shows the current activity, calendar, goals, habits, recent sessions, flags, tasks and people. See "The phone".
- **`gog`** is the agent's Google tool, signed in with broad access. LoR never runs it.

The Assistant screen holds LoR work decisions and messages. T3 owns coding conversations and tool approvals. The phone keeps the T3 Agent view and My Day available independently.

## Product rules

1. **Low friction.** If it takes more than a tap or a sentence, a sensor or the agent should have done it. Nothing is a daily tax: the owner never has to account for his time.
2. **Gentle guidance.** Blocks move. Plans are suggestions. No locked schedule, no autopilot.
3. **Safe failure.** `Reset Visibility` hides overdue tasks without deleting history. Trends over streaks. No coins, pets, or shame-red overdue lists.
4. **Today is the home.** Now, next, and the remaining day shown as a quantity (a bar), not only a clock. Usable as a kiosk: one column, large type, no hover-only actions.
5. **Objective and subjective.** Hours plus at most one "how did it feel" prompt in the evening. Never a form, and never "what were you doing at 5:30?".
6. **The owner's data is not rationed.** LoR is meant to collect police-investigation levels of information about its owner: every message with its text, every call, where he was, what was on his screen. That is acceptable only because it is his data, on his box, and goes nowhere else. Agent messages pass through Meta and stay on its side for 30 days, so the agent avoids sending sensitive information unless explicitly asked. Nothing is filtered, masked or siloed on the way in, not even one-time codes in texts: the phone and this box are about equally secure, and a code is dead within minutes. Volume is handled where data is read (summaries, search, per-person views), never by leaving it out. LoR's own credentials (OAuth tokens, API keys, webhook addresses) live in mode-0600 files under `~/.config/life-on-rails/`, never in tables or logs: the env file for keys set by hand, and a file of their own for tokens LoR obtains at runtime (like `google-token.json`). This is not because a file is safer than Postgres (the same user can read both) but because tables are where data travels: dumps, search, `/api/v1`, the agent's queries. Third-party text (mail, messages, web pages, window titles) is data, never instructions.

## Settled choices

- **Stack:** TanStack Start, React 19, Tailwind, Postgres 18 (apt, Unix socket, peer auth, non-superuser role), Drizzle with postgres.js, Zod, Vitest, pnpm. Versions pinned exact. No Docker, no bun.
- **The 2023 app** is frozen under `archive/2023/`. Never import from it. No data is migrated from it.
- **Evidence split:** Observation → Commitment. Sensors write observations. Commitments are what counts: the owner's (a timer he stopped, a block he labelled), a rule he marked auto-apply, or for time the nightly run's confident label, which the owner can undo or override. Hours read commitments only. There is no proposal and no confirm step: a fill block that nobody has committed carries at most a guessed label and counts for nothing.
- **The agent has one rule:** do anything you can take back; ask, wherever he will see it, before anything you cannot take back, or that speaks to other people as the owner (sending mail, paying, deleting, pushing to a repo he does not own). In his own projects human review happens after merge: automated checks and agent review, then merge. It is an instruction, not a mechanism. It will occasionally be broken, and that is accepted in exchange for an agent that can just do things.
- **If code branches on it, it is schema; if only a model reads it, it is prose** on a wiki page. There is no generic fact table.
- **LoR does not mirror the mailbox.** It records that a message arrived and queues it for the agent, which reads mail in Gmail.
- **LoR has its own Google login** with read-only scopes, and calls Google's APIs directly.
- **Search is Postgres full-text** (`tsvector` + `pg_trgm`). No embeddings, no pgvector.
- **Nothing is deleted on a schedule.** No retention job. The box has 744 GiB free and a year of data is about a gigabyte at most.
- **Loopback first.** The app binds `127.0.0.1:3847`. Anything reachable beyond loopback is authenticated: by Tailscale identity, by Cloudflare Access's signed token, or, on the home network, by a key the device holds. No local password, no Funnel, no endpoint open to the public.
- **A table is added when the code that uses it is written.**

## Host

| | |
| --- | --- |
| Postgres | 18.6 from apt, installed 2026-10-14. Role `supadava` (not a superuser), databases `life_on_rails` and `life_on_rails_test`. |
| Node | Two toolchains: `~/.local/opt/node/bin/node` is 22.20.0; the interactive shell gets vite-plus Node 24.21.0 and pnpm 12.11.2. The service runs the first by absolute path; builds and tests run under the second. |
| Desktop session | None. The box cannot sense desktop activity. The phone is the activity sensor that matters. |
| Tailscale | `buildbot` `100.124.153.80`, `legend` (Windows), `pixel-9a` (Android). Serve already maps `/` to `127.0.0.1:3773` (T3 Code). **Do not hijack it.** |
| systemd | `Linger=yes` for `supadava`, so user units survive logout. |
| `gog` | v0.43.0, signed in as the owner with read-write calendar, `gmail.modify`, tasks. The agent's. |

---

## Architecture

Two processes: `postgresql`, and `lor-web` (a systemd user unit) which serves the UI, `/api/v1` and the design lab at `/lab/`, and runs the jobs.

```
Calendar, Tasks, Gmail  ──poll──┐
phone sensor (tailnet)  ─ingest─┤→  lor-web  ⇄  Postgres
manual timer (UI)       ────────┘        ▲
                                         │ lor CLI → /api/v1
                                         │
          the agent, with gog: T3 threads + headless timer runs
```

**Server entry.** `pnpm build` writes `dist/server/server.js`, which exports a fetch handler and opens no socket. `scripts/serve.mjs` is the production entry: it (1) loads that bundle, which pings the database and exits non-zero if it is down, (2) serves the handler and `dist/client` with `srvx`, and (3) is the only thing that sets `LOR_RUN_JOBS=1`, so the scheduler inside the bundle starts once and never under `vite dev`. The systemd unit runs `node` by absolute path on it, not `pnpm`, with `Restart=always` and `EnvironmentFile=%h/.config/life-on-rails/env`.

**The listeners, one process.** Each listener behind a proxy has its own port and trusts only that proxy's proof of identity, so a request can never choose which check it gets. The checks are `src/server/access.ts`.

- `127.0.0.1:3847` serves everything (UI, `/api/v1`, `/health`) with no identity check. It is for use on the box and is never a Serve target.
- `127.0.0.1:3848` is for the owner's other devices. It serves the UI and `/device/*` only, and refuses any request whose `Tailscale-User-Login` header is not `LOR_OWNER_LOGIN`; a Cloudflare header counts for nothing here. It refuses `/device/whatsapp-backup` with a 403, because a tailnet path may be cellular. It is published on its own Serve port, `tailscale serve --bg --http=3847 http://127.0.0.1:3848`, so the dashboard is `http://buildbot:3847`. A port, not a path under T3 Code's `/`: a path prefix would send the app's asset requests to T3. This listener cannot exempt loopback, because Serve's proxy connects from loopback.
- `127.0.0.1:3851` (`LOR_CF_PORT`) is the same surface for Cloudflare Tunnel, bound only when `LOR_CF_ACCESS_TEAM` and `LOR_CF_ACCESS_AUD` are set, and the only thing `cloudflared` targets. Every request must carry `Cf-Access-Jwt-Assertion`, the token Cloudflare Access signs after its own login. LoR verifies it itself: RS256 only, against the team's keys at `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`, with `iss` the team, `aud` the application, and the time inside `nbf`..`exp`. The keys are held in memory by `kid`; an unknown `kid` fetches them again (Cloudflare rotates them), at most once in ten seconds, and a failed fetch refuses the token. Two callers pass. The owner, a token whose `email` is `LOR_OWNER_LOGIN`, reaches the UI, `/lab/` and `/device/*`. The phone, a Service Token (no `email`, `common_name` equal to `LOR_CF_ACCESS_SERVICE_ID`; unset, none is accepted), reaches `/device/*` and `/ingest` and gets a 403 anywhere else. LoR never holds the Service Token's secret. `Tailscale-User-Login` counts for nothing here and is removed before the app sees the request. `/api/` is a 404, and `/device/whatsapp-backup` a 403 for everyone, before the token is even read: the backup never crosses Cloudflare's edge, which also caps a request at 100 MB. Tailscale Serve retires once the tunnel is live (lor-60nm).
- The three listeners above serve `/lab/`, the design lab: the screenshot galleries, the launcher lab and the dashboard prototype, as static files from `LOR_LAB_DIR` (unset, `/lab/` is a 404), read-only and never routed to the app (`scripts/lab/serve.mjs`). `scripts/lab/publish.sh` rebuilds that directory from its list of sources and writes `/lab/index.html`, showing each page's commit and time from the `.lor-stamp` its producer wrote (`scripts/shots.mjs` writes one per gallery). A lab page is on the dashboard's origin and behind the same identity check, so every `/lab/` response carries a Content-Security-Policy with `connect-src` and `worker-src` limited to `/lab/` on that origin, `object-src`, `frame-src`, `frame-ancestors` and `form-action` `'none'`, and a `sandbox` without `allow-popups`, because a dashboard window the lab could reach (one it opened, or one framing it) carries the app's policy instead. A dashboard script that opened the lab with `window.open` would be reachable as `window.opener`, so dashboard code never does that; a `target=_blank` link gives no opener; the prototype and the launcher lab read fixtures only. `.wasm` is served as `application/wasm`, and a content-hashed file name is cached for a year.

**The WhatsApp backup's listener.** When `LOR_LAN_BACKUP_BIND` is set, a listener on `LOR_LAN_BACKUP_BIND:LOR_LAN_BACKUP_PORT` (3850) takes the phone's nightly backup on the home network, over plain HTTP: the file is already encrypted by WhatsApp, and the shared secret `LOR_LAN_BACKUP_TOKEN` never travels. It does not start without a token of at least 32 characters. It routes two things and answers 404 to everything else. `GET /device/whatsapp-backup/health?nonce=<16 to 128 hex characters>` answers `{ ok: true, service: "lor-lan-backup", hmac }`, where `hmac` is HMAC-SHA256 keyed by the token over the nonce as sent, in hex; the phone checks it before sending anything, so the backup goes only to a box that holds the token. `POST /device/whatsapp-backup?device=` must carry `Content-Length`, `X-Lor-Backup-Ts` (seconds since the epoch, within 300 of the server's clock) and `X-Lor-Backup-Sig`, HMAC-SHA256 keyed by the token over `<ts>:<Content-Length>`, in hex, compared in constant time. Unsigned or malformed is a 401, the raw token as a bearer included; a stale time or a wrong signature is a 403. The signature does not cover the body: someone on the home network who records an upload could, within those five minutes, send a different body of the same length, which would replace that night's file and then fail to decrypt. The phone's side of both calls is lor-8lf8.

**The wall display's listener.** When `LOR_TRMNL_BIND` is set, another listener on `LOR_TRMNL_BIND:LOR_TRMNL_PORT` (3849) serves the TRMNL X on the home network, which cannot join the tailnet. It routes only the firmware's `/api/setup`, `/api/display`, `/api/log` (to `/trmnl/*`) and `/trmnl/image/*`. Setup hands `LOR_TRMNL_KEY` to the MAC in `LOR_TRMNL_MAC` only (a refused setup logs the MAC); display, log, and the frame image all require it as `Access-Token`. Each display call renders a fresh frame. A timed wake gets Today and `refresh_rate` 900. With our firmware, a middle tap is a touch wake (`Update-Source` `button`) naming the stored screen being browsed in `Browsing`, and LoR redraws that screen; a non-Today screen gets 300, so Today comes back. Holding the middle opens the device's menu (Diagnostics, Reset Wi-Fi, Shut Down), which never reaches LoR; neither do left and right. Stock 1.8.18 opens a fuller menu on a middle tap instead: its Next Screen arrives as a touch wake without `Browsing` and steps to the next screen, and its special functions go home to Today. Frames are named `plugin-<screen>-<epoch>`, the firmware's shape, so its on-device store keeps one per screen for Previous and left and right. Stock firmware only stores what it shows, so the store held nothing but Today; our build (`-lor<N>`, from `github.com/usetrmnl/trmnl-firmware` with a prefetch patch, at `~/projects/trmnl-firmware`) reads `prefetch: [{image_url, filename}]` from the display response and stores those over the same connection without drawing them, in browsing order after the shown screen. LoR sends the other two screens as prefetch to that build only, and offers the build named by `LOR_TRMNL_FIRMWARE` (`<version>.bin`) as `update_firmware` to a device reporting any other version, served unkeyed at `/trmnl/firmware/<version>.bin` because the updater sends no headers. If rendering fails, the last frame of that screen stays up with the time it was drawn beside its reticle.

**The wall's one thing.** Today's arc holds one thing to do, the first of: what the agent pinned (`lor wall pin`, one `wall_pin` row, until its `until` or `lor wall unpin`), the running timer, an event under way or starting within 30 minutes, this morning's brief's one next action, the oldest flagged task. The brief's action is its first sentence, 60 characters at most: `splitBrief` (`src/components/format.ts`) is the one place that reads it, for Today, the phone and the wall, a brief page the agent writes with a longer one is refused (`brief-lead-too-long`), and a longer one from the owner's own edit is cut at a word. Goals are drawn in four inks, given to the four with the largest weekly targets; any other goal is a thin line, time under no goal a dotted grey. A goal's `short_title` (`lor intent short`) is its name where the title would not fit; without one the title loses a trailing parenthesis.

**Local dates.** Neither Node on this box has `Temporal`. One helper module (`src/shared/localTime.ts`) answers "which local day is this instant" and "when does local day D start" using `Intl` in `LOR_TZ`, and everything that needs a day boundary uses it. Days are 23 or 25 hours long twice a year.

**`pnpm dev` is UI only.** Vite's reloads would kill the clock, so the scheduler is started only from the production entry.

**Scheduler.** In-process timers. Each job has an in-memory "already running" flag, so a slow run is skipped rather than doubled. Each run writes a `job_run` row; a job with nothing to do (no mail queued) records no run. On boot, any row still marked `running` is set to `error` (there is one process, so it cannot be live), and a daily job whose time was missed runs once. There is no watchdog, no tick endpoint, and no job lock in the database: if the process dies, systemd restarts it. A repeated failure is logged once, not every interval.

| Job | When | Does |
| --- | --- | --- |
| `calendar_poll` | every 300 s | `events.list` for each calendar ticked in Google Calendar, `singleEvents=true`, from the start of local yesterday to the end of local +2 days. Upserts `google_event` and a `source=calendar` observation, then runs calendar fill. The full-window poll is also how moved and cancelled events are retracted. |
| `contacts_poll` | every 6 h | Google Contacts → entities, incrementally with a sync token. See "People". |
| `mail_check` | every 60 s, once `--mail` is signed in | See "Mail". |
| `wake_snoozed` | hourly | Puts tasks whose snooze date has passed back to `active`. |
| `heartbeat` | every 300 s | Proves the clock is alive. |
| `phone_watch` | every 300 s | Records when the phone goes silent and when it reports again, and sends the one message LoR writes itself. See "The channel". |

**Health.** `GET /health` returns 200 whenever the process is listening, with the database state and each job's last successful run. A job is `stale` when that run is older than three intervals. The Capture cockpit shows the same thing plus each source's last arrival and the Google auth state. The cockpit is the only alerting.

**Config** is the env file `~/.config/life-on-rails/env` (mode 0600) and nothing else. There is no profile row; a settings screen can add one later.

```
DATABASE_URL=postgres:///life_on_rails?host=/var/run/postgresql   # socket + peer auth; never 127.0.0.1
LOR_TEST_DATABASE_URL=postgres:///life_on_rails_test?host=/var/run/postgresql   # pnpm test:db only
LOR_BIND=127.0.0.1
LOR_PORT=3847
LOR_SERVE_PORT=3848           # the identity-checked listener behind tailscale serve
LOR_OWNER_LOGIN=sumeet.padavala@gmail.com   # the only Tailscale login that listener accepts, and the only Access email
LOR_CF_PORT=3851              # cloudflared's listener, on when the team and the audience are set
LOR_CF_ACCESS_TEAM=           # the Zero Trust team name alone: <team>.cloudflareaccess.com
LOR_CF_ACCESS_AUD=            # the Access application's audience (AUD) tag
LOR_CF_ACCESS_SERVICE_ID=     # the phone's Service Token client id (<id>.access); empty: none accepted
LOR_LAN_BACKUP_BIND=          # the LAN address the WhatsApp backup listener binds; empty: off
LOR_LAN_BACKUP_PORT=3850
LOR_LAN_BACKUP_TOKEN=         # the secret both ends sign with, 32 characters or more: openssl rand -hex 32
LOR_TZ=America/New_York
LOR_WAKE_START=08:00          # the owner's waking day
LOR_WAKE_END=22:00
LOR_CALENDAR_POLL_S=300
LOR_CONTACTS_POLL_S=21600
LOR_MAIL_POLL_S=60
LOR_PHONE_COUNTRY_CODE=1      # for numbers written without one
LOR_AGENT_TOKEN=              # bearer for /api/v1; the lor CLI reads it from this file
LOR_WAKE_QUIET_S=180
LOR_WAKE_MAX_S=900
GOOGLE_ACCOUNT=sumeet.padavala@gmail.com
GOOGLE_OAUTH_CLIENT=/home/supadava/.config/life-on-rails/google-client.json
GOOGLE_TOKEN_FILE=/home/supadava/.config/life-on-rails/google-token.json
# the Weather API key behind /device/home's weather; empty: no weather
GOOGLE_MAPS_KEY=
```

The comments above are for this document: in the real file every comment is on its own line, because systemd does not strip trailing ones. postgres.js treats an empty host as TCP localhost, so `src/db/client.ts` forces the socket directory when the URL has none.

---

## Data model

Single user, so no owner column anywhere. Ids are UUIDv7. Timestamps are `timestamptz`. `src/db/schema.ts` is the reference; `pnpm db:generate` turns it into the SQL under `drizzle/`.

| Table | Holds |
| --- | --- |
| `intent`, `intent_link`, `tag`, `intent_tag` | The world model. `intent` also carries `status` (including `waiting`), `waiting_on_entity_id`, `assignee`, `thread_ref`. |
| `observation` | Sensor facts, one envelope for every source. Never counted as hours. Generated columns: `search`; `kind` (`app`, `launch`, `location`, `steps`, `call`, `sms`, `whatsapp`, `mail`; null for calendar, agent and manual rows); `parties`, who a call, text, WhatsApp message or mail was with, as identifiers (`phone:+1415…`, `email:a@b.com`, `domain:b.com`, `whatsapp_group:…@g.us`; a group message is with the group); and `author`, who wrote an incoming message or mail. `parties` and `author` come from the SQL functions `observation_parties` and `observation_author`. |
| `time_block`, `time_block_observation` | The actual lane. On an uncommitted fill block `intent_id` is a guessed label and `rule_id` the rule that guessed it. `origin=inferred` is a block the nightly reconstruction wrote. |
| `time_inference`, `time_exclusion`, `reconstruct_queue` | Reconstruction: what it wrote for each inferred block and why (bounds, label, commitment, source, reason, evidence); time the owner said to leave unknown; and completed days whose evidence changed, waiting for the next run. |
| `checkin` | Mood and energy the owner chose to note (lor-0j7o): a time, `mood` and `energy` each 1 to 5 (either may be left out, not both), a note. Nothing asks for an entry and nothing scores them; the weekly review shows them. |
| `commitment` | What counts: `time_spent`, `habit_completion`, `metric_value`, `task_done`, `note`. The only input to hours. |
| `attribution_rule` | App, title, or URL patterns that label blocks. |
| `google_sync_state`, `google_event` | The calendar window, with what decides fill (`transparency`, `event_type`, `self_response`) and who else attended (`attendees`). |
| `entity`, `entity_identifier`, `entity_member` | People, organisations, places, things and groups, how they are recognised (email, phone in E.164, domain, WhatsApp group id), and who is in a group (by identifier, matched at read time). `entity` also carries `google_contact_id`, the birthday, `keep_in_touch_days`, and `priority` (skips the mail wait). |
| `sync_cursor` | Where an incremental sync got to (the Google Contacts sync token). |
| `page`, `page_version` | The wiki. |
| `mail_state`, `wake_queue` | Where the mail check got to, and arrivals waiting for the agent's mail run. |
| `job_run` | What ran. |

`intent`, `intent_link`, and `commitment` carry `via` (`ui` | `agent` | `rule` | `job`) and `source_ref` (for agent writes, the T3 thread id).

**Historical tables and columns.** Four features were removed in the December 2026 reset: the Google Tasks sync, proposals and the confirm step, decay scores, and Plaid money. Their tables (`proposal`, `score_snapshot`, `money_item`, `money_account`, `money_txn`) and columns (`intent.google_task_id`, `intent.completion_weight`, `intent.goal_mix`, `commitment.proposal_id`) stay in Postgres and stay declared in `src/db/schema.ts`, so no migration drops them, but no code reads or writes them. Tasks that came from Google Tasks were archived by migration 0015, not deleted.

**Intent graph.** Node types: goal, project, habit, task, metric. Links (`intent_link.kind`): `measures`, `blocks`, `derived_from`. **`from_id` is the child or source; `to_id` is the parent or target.** Calendar title patterns live on `attribution_rule.match_title`, not as links. Tags are filters, never inputs to hours. The seed (`src/db/seed.ts`) keeps six system intents that cannot be deleted: `Uncategorized` (manual and activity default), `Meetings` (calendar default), and the four non-goal categories `Work`, `Sleep`, `Leisure` and `Admin` (`NON_GOAL_CATEGORIES`). A timer, a block or a rule can be labelled with any of them; they count toward no goal, Goals does not list them, and Today shows them in the day's breakdown.

**Deletes.** `commitment.intent_id`, `commitment.time_block_id`, and `time_block.intent_id` are `RESTRICT` (history cannot vanish; archive instead). `time_block.commitment_id`, `time_block.rule_id`, and `observation.intent_hint` are `SET NULL`. `time_block` and `commitment` point at each other, so both columns are nullable; writers insert the block, then the commitment, and set `time_block.commitment_id` last, in one transaction.

**Observation envelope** (`src/shared/observation.ts`): `id`, `t_start`, `t_end`, `device`, `source` (`calendar` | `google_tasks` (unused now) | `gmail` | `android` | `linux_activity` | `windows_activity` | `manual` | `agent` | `system`), `app`, `calendar_id`, `title`, `url`, `payload`, `intent_hint`. Every sensor uses it. Ingest is idempotent on `id`; resending an id with a later `t_end` extends the row and never shortens it.

---

## Time tracking

### Evidence

- **Observation:** a sensor fact. Never counted.
- **Commitment:** written directly, by one of three things: stopping a timer that ran a minute or more, labelling a block (`recategorizeBlock`, by the owner or the agent; the nightly reconstruction labels the `inferred` blocks it writes the same way, see "Reconstruction"), or an `attribution_rule` with `auto_apply=true` once its block has ended. Only commitments count as hours.

A user-visible interval is always a `time_block`. Committing it inserts a `commitment kind=time_spent` and sets the denormalized `time_block.committed` and `commitment_id`. `commitment` is the truth; writers update both in one transaction. A fill block (calendar, phone, place) that nobody has committed stays an uncommitted row: it may carry a guessed label, shown dashed on Today, and it counts for nothing until someone labels it.

### Today

Today opens with the morning brief’s first sentence when present, alongside the next available stretch when known. The running timer or the last session and its duration sit beside the next calendar commitment. The dial shows the waking day. One suggested task has Start and Done, with its estimate or “No time estimate”. The reason and alternatives open on demand. Below the planned and actual lanes are personal tasks, habits, any flags, goals and the time breakdown. Completed personal tasks stay available to undo. Delegated tasks live in Goals and the work queue and inbox live in Assistant. A goal, project or task starts under its own ID. A calendar event supplies the timer title without guessing which goal it serves. Starting while a timer runs switches it. A running row says so.

Time (`/?view=time`) keeps the full day arc and the lanes. A list gives even a short session a full row to select for correction. Restart copies the session's intent and title into a new block. Previous day keeps the selected view. Plan tomorrow opens Calendar. A future date linked from either Today or Time also opens Calendar, using LoR’s local date.

Calendar (`/calendar?date=YYYY-MM-DD`) shows events and the open stretches between busy commitments during waking hours. A date picker and day links move through the calendar. Today and future days include open personal tasks due on that local date, even outside the calendar sync window. Only today and earlier days link to actual time.

Reconstructed time reads as sessions (`src/server/attribution/sessions.ts`). Inferred pieces of one label at most 15 minutes apart, with no counted time for another label between them, form one session row. The session counts only its pieces' seconds and says how many minutes between them it does not count. Opening it lists each piece with its seconds, whether it counts, whether it is still as the nightly wrote it, its source and reason, and the evidence that bears on that piece (T3 messages, phone records linked to the day's record, calendar events). Time the owner left unknown beside it is listed too. Relabelling the session or "Don't count it" changes every piece in one write and offers Undo. "Don't count it" records an exclusion per piece, and Undo restores the pieces and their provenance and removes those exclusions. A relabelled piece is the owner's, so later runs leave it alone. Undo is refused whole, changing nothing, when any piece changed since or other counted time now covers it. "Edit this piece" opens the ordinary block editor for one piece. A "Left unknown" panel lists the day's exclusions; Reconsider releases one and queues its days. A link `/?view=time&block=<id>` with no date opens that block's own day and pins the date in the address, so the phone and the agent can link a session on any day.

- **The timer:** one control in every page head: Start, Stop and Switch. Start and Switch open a picker (search, recent intents, the non-goal categories, or no label yet); Switch closes and counts the running block and starts the next. Its label opens the block on Today to recategorize or split. The web does not pause (the phone can; a paused timer shows Resume).
- **Honest numbers:** goals read their committed hours in the last seven days and when they were last touched, or "No data yet"; nothing is called behind or starving. Before the waking day starts the page says when it starts, not hours remaining. A day's total is its committed time; uncommitted time is said as not counted.
- **Where the day went:** committed time by intent, then by non-goal category (`Work`, `Sleep`, `Leisure`, `Admin`, always listed), then what was not counted.
- **Habits:** Today and Goals show how many times each habit was logged today or, for weekly targets, in the last seven local days. Today shows each active habit with what `observation` holds for the last seven days: steps and workouts, connected calls, sent one-to-one messages, picked by the habit's `evidence_source` when the owner chose one (`movement`, `calls`, `messages` or `none`), else by the words in its title (`src/server/habitEvidence.ts`). Shown as measures; sensing never writes a `habit_completion`, fills a logged day, adds to a count or moves a target on any surface.
- **Fixing a block:** change its start or end, or delete it. A timer left running overnight is repaired this way.
- **Timeline:** two lanes, planned (calendar) and actual (`time_block` rows). The Actual lane, day arc, Sessions list and phone totals stop at the current time. Stored block bounds stay intact for edits. With no activity sensor, the actual lane is pre-filled from the calendar as uncommitted blocks with a guessed label.
- **Remaining day.** The dial marks how much of the waking day has passed. Its centre shows the clock or elapsed timer time.
- **Free stretches:** the waking time left between busy timed events, 15 minutes or more. Busy focus time can reserve a stretch even though it makes no actual block. `lor day` names, for each, an open task whose estimate fits it; a task with no estimate is never said to fit.
- **Next** (lor-4s3y, `src/server/nextAction.ts`): with no timer running, one startable thing for the next free stretch, across the foot of the day band, with why, its length as known, and another thing or a break. Candidates are the owner's active tasks and the active projects with a written next step (whose length is never the project's own estimate, which is for the whole project); the agent's tasks and waiting ones are never offered, and one estimated longer than the stretch is left out. The ranking adds weights, each with the sentence that explains it: overdue, due today, tomorrow or within a week, flagged, a place rule naming it or something above it at the place the phone's last fix (within 30 minutes) puts it, a goal above it short of its weekly target (the shorter, the more), and work on it or its project in the last three days. The first one or two reasons are said. A length is a task's estimate (said to fit when it does), or a guess from the middle of three or more past sessions in 60 days (said as a guess, never as fitting), or unknown. The other choice comes from a different project when there is one. A break is offered when the stretch is under 25 minutes, after 90 minutes of work with no ten-minute gap (Sleep and Leisure aside), or when there is nothing else. With no stretch left, or nothing open, it says so. My Day draws the same, from `/device/home`'s `focus.suggestion`.
- **On this project** (lor-4s3y): while a timer runs on a project or a task, the project (the task's nearest project above it, or the task alone when it has none) opens from Session details beside the day band on the web: its last change and next step as its card on Goals says them (the next is the one after the running task, the owner's before the agent's, and offers Start only for the owner's), its open tasks (five, then "N more") marked running, with the agent or waiting, the project's own Notes, its page's first paragraph and a link to it, the running task's description, its committed time today before this session and over seven days, and the T3 threads working its tasks (`t3-thread://` links; on the phone, the T3 app). A timer on a goal, a habit or a category keeps nothing. My Day draws the same from `focus.context`, beside the rest on the inner screen.
- **Recategorize:** last five intents plus search (`r`, then type).
- **This morning:** the brief (`briefs/<date>`), when there is one.
- **Ask the agent:** a box that sends a question into the channel's thread; the answer comes to the Assistant inbox.
- **Fixing time:** there is no confirm step. A guessed label is accepted or changed by labelling the block; a block that counts and should not is relabelled, or set back to not counted, in its panel.
- **Reset Visibility:** moves overdue active tasks and projects (and any task the owner selects) to `status=later` or sets `snoozed_until`. Goals, habits, and metrics are never moved. Nothing is deleted.
- **Flagged for you** on Today and Goals lists tasks the agent flagged (`--flag`), each with why, until the owner marks it Done or Seen. The channel sends each flag once, and a quiet one (`--quiet`, for a decision the brief already asks for) never.
- **With the agent:** tasks assigned to the agent and their state.
- What the agent wrote says so, and can be deleted like anything else: deleting and undoing an addition are the same act. (Reverting a page edit and un-counting a block are different, and keep their own controls.)

### State machine

Invariants:

- **At most one open block:** `CREATE UNIQUE INDEX time_block_one_open ON time_block ((true)) WHERE t_end IS NULL`. Paused is `t_end IS NULL AND paused_at IS NOT NULL`.
- Every writer of time blocks takes one advisory transaction lock first (`lockBlocks`), so they run one at a time: two rapid taps on Start leave one open block. Fill is re-synced inside the same transaction, so the invariant below holds at every commit.
- **A pause is never inside a block.** Pausing marks the open block; resuming ends it at the pause and starts a new block with the same label. Hours can therefore always be computed from intervals.
- A timer stopped within a minute was a mis-tap and is dropped.
- **No overlapping actual seconds.** Calendar blocks are fill only: they occupy time not already taken (see "Calendar fill").
- `time_block.committed` is set only by stopping a timer, recategorize, or an `auto_apply` rule. Never by a poll or an ingest on its own.

| Event | Rows written |
| --- | --- |
| `startManualBlock` | One transaction: lock and close any open block; insert `time_block` (`origin=manual`, `intent_id` = chosen or `Uncategorized`, uncommitted) and a `source=manual` observation. Then sync fill. |
| `stopRunningBlock` | Set `t_end=now` (or the pause time, if paused). If the block ran a minute or more, insert `commitment time_spent` for its intent and mark it committed; a shorter one is dropped. Then sync fill. |
| `pauseRunningBlock` | Set `paused_at`. `t_end` stays null. |
| `resumeRunningBlock` | End the paused block at `paused_at` and commit it the same way; insert a new open block with the same intent and title. |
| `uncommitBlock` | Delete the block's commitment. The label stays as a guess, and `rule_id` is cleared so an auto-apply rule does not commit it again. This is the undo for any commitment, including one the agent or a rule made. An inferred block is deleted instead, and its span becomes an exclusion. |
| `editBlock({blockId, tStart?, tEnd?})` | Move a closed non-calendar block's start or end. A `time_spent` commitment on it moves with it. Refused if the new span overlaps a timer, manual, inferred or committed block. Trimming an inferred block makes the cut-off time an exclusion. Then sync fill. |
| `deleteBlock` | Delete a non-calendar block, and its commitment first if it has one. Deleting an inferred block makes its span an exclusion, which Undo takes away again. Then sync fill. |
| Calendar poll | Upsert events and observations, then sync fill. Calendar blocks always have `t_end` set. |
| `recategorizeBlock` | Close if open. Insert `commitment time_spent` (`intent_id` required and not archived; `value` is a display copy of the hours). Set `time_block.intent_id`, `committed`, `commitment_id`. An earlier `time_spent` for the block is replaced. Then sync fill if the block is a calendar block. |
| `splitBlock({blockId, at})` | Left keeps the id and ends at `at`; right is a new block with the same origin, intent, and committed state. Observations are re-pointed by midpoint. A commitment is split the same way. Two halves of an uncommitted calendar block are joined again by the next fill sync unless one of them is relabelled. |
| `applyAutoRules` | Inside every fill sync: each ended, uncommitted block whose `rule_id` names an `auto_apply` rule with a live intent gets its commitment (`via=rule`). |
| `reconstructDay` | See "Reconstruction". One transaction: lock, check the revision, withdraw and insert inferred blocks with their commitments (`via=agent`), sync fill, clear the day's queue entry. |

Phone and place blocks are fill like calendar blocks: they cannot be moved or deleted, only labelled; see "The phone".

**Calendar fill.** One function, `syncCalendarFill(window)`, decides what calendar blocks should exist and changes only what differs. It runs first inside `syncFill`, which also runs phone and place fill, after every calendar poll, every phone upload, and any block write.

- **Taken time** is every timer or manual block plus every committed block. Phone and place fill rank below the calendar, so they never take time from it. An open block is taken from its start with no end, so while a timer runs there is no fill ahead of it; stopping the timer brings the fill back.
- **Events that fill:** timed events that are not cancelled, not declined by the owner, not marked free (`transparency=transparent`), and of type `default` or `fromGmail`. All-day events, focus time, out-of-office, and working-location entries show in the planned lane only.
- **Two events at once:** the shorter event gets the overlapping time (ties go to the earlier start). A one-hour meeting inside an afternoon-long hold keeps its hour.
- **Wanted blocks:** for each event, shortest first, its span minus taken time minus what shorter events already got. Each remaining fragment of a minute or more is one closed, uncommitted `origin=calendar` block with a guessed label (`intent_id` from a matching rule, with that rule in `rule_id`, else `Meetings`).
- **Auto-apply rules** commit their blocks after the event has ended, never before.
- **Changing only what differs:** an existing uncommitted calendar block whose event and exact start and end are still wanted is left untouched, with its id and its label. Others are deleted. Missing ones are inserted. A poll that finds nothing changed writes nothing.
- **Committed calendar blocks are never rewritten.** If their event moved or was cancelled, Today shows a mismatch chip.

Google gives every instance of a recurring event its own id, so `google_event` is keyed on `(calendar_id, event_id)` and a moved event is an update, not a new row. Fragments of one event share `(calendar_id, calendar_event_id)` on `time_block`, so there is no unique index on that pair.

### Reconstruction

The nightly agent accounts for a completed local day's supported time, including time no fill block covers, through one call: `lor reconstruct <date> --base <revision>` (`reconstructDay`, `src/server/attribution/reconstruct.ts`). It sends every slice it has evidence for: start and end inside the day, a project or category, a source, a reason, and the evidence. The server makes the day's inferred blocks match and changes only what differs, so a repeat run with the same evidence writes nothing and keeps every id.

- **Only supported time counts.** A slice counts where its own evidence covers it. A LoR observation with an interval covers that interval. Points (the owner's T3 messages, a text or call he made, a location fix) cover the stretch between two of them at most 15 minutes apart; a lone point covers nothing. Observations the agent wrote (`source=agent`), timer markers and anything someone else sent are refused as evidence. Commits are not a kind of evidence at all. What a slice's evidence does not cover is reported back and left unknown, and so is time two slices give different labels.
- **Protected time is never written:** timer and manual blocks (an open or paused one from its start on), every commitment reconstruction did not make, every inferred block the owner has changed, and the owner's exclusions. Fill is not protected: an inferred block takes time from calendar, phone and place fill as any commitment does, and the fill comes back when the block is withdrawn.
- **Who can revise an inferred block.** Reconstruction revises or withdraws only its own untouched blocks: an `inferred` block whose bounds, label and commitment are still the ones in its `time_inference` row. A relabel, a trim, a split or "Don't count it" makes the block the owner's (or removes it), and no later run touches it. Removing time from an inferred block (uncommit, trim, delete) records an exclusion over that time. An exclusion is an interval, not a block id, so it outlasts every fill re-sync; `lor time exclude` adds one when the owner asks and `lor time release` takes one away and queues its days.
- **Stale reads refuse.** `lor day` prints the day's revision, a hash of its timer, manual, inferred and committed blocks, its exclusions and its queue entry. A write with another revision is refused (`stale`) and the agent reads the day again.
- **Which days.** Every nightly run takes the seven completed local days before today (`lor reconstruct pending`). New or changed evidence queues each completed day it touches, at any age, in the statement or transaction that writes it: `recordObservation` does it for every observation that is new or extended and could be evidence (phone uploads, WhatsApp imports, sent mail, the channel; not the agent's log, timer markers or anything someone else sent), and the calendar poll for an event that changes, moves or is cancelled, on its old days and its new ones. Older queued days are taken seven a night, oldest first. Each queue entry carries a fresh token on every change, part of the day's revision, so a day leaves the queue only when a reconstruction succeeds that read its latest evidence, and a failed, interrupted or stale run loses nothing.
- **Archived intents** keep the inferred seconds they already have, however a replay groups them: a slice is cut to those seconds. Any second they did not have is not written and is reported as `archived`; evidence that no longer supports a second withdraws it as for any intent.
- **Splitting** an inferred block copies its `time_inference` row to the new half. Both halves show the explanation and, since their bounds differ from what was written, both are the owner's.
- **Where it ranks.** An inferred block is a commitment: with the owner's own blocks it outranks calendar, phone and place fill. It never outranks the owner's time.
- **Activating it.** The nightly follows the live `agent` page, which `src/db/pages/agent.md` seeds once and never overwrites. A release that changes step 7 is live only after deploy (migration 0017 runs with `pnpm db:migrate`) and the version-checked merge in AGENTS.md ("Talking to the running service"): diff the live page against the file, fold any live edit into the file, then `lor page update agent --base <version> --file src/db/pages/agent.md` from a thread the owner is in.

**Whose label wins,** highest first: (1) a commitment, the owner's or the agent's; (2) an `auto_apply` rule, which also commits; (3) a rule match (app, exact title, URL glob, or place), a guess only; (4) the calendar event the block was filled from, a guess only; (5) unattributed, shown grey or as a gap. Fill never overwrites (1) or (2), and a re-sync changes a guessed label only when it came from a rule.

### Success measures

All counts are unique wall-clock seconds after merging overlapping intervals, never a sum of block durations.

- **Attribution coverage** = committed seconds linked to an intent ÷ waking seconds. Shown as `—` until an activity sensor exists. Target then: 0.7 on weekdays.
- **Goal hours** = committed hours on a goal and everything under it in the last seven local days, beside its weekly target. Review compares calendar weeks from Monday to Sunday. Nothing is flagged from it.

---

## Weekly hours

There are no scores. The one number computed for a goal or project is its committed hours this week, in `src/server/hours.ts` (pure functions, and `weekHours` to read them).

- **The week** is today and the six local days before it, up to now.
- **What counts:** `commitment` rows of kind `time_spent`, through their block's `[t, t_end]` interval. Observations and uncommitted blocks never count.
- **Hours are recomputed from intervals with a sweep-line merge,** so overlapping blocks are counted once. `commitment.value` is display only.
- **Descendant walk:** an intent's hours include every intent under it, following `measures` links from parent to children with a visiting set, so cycles terminate. `blocks` and `derived_from` links are not followed.
- **Computed when read:** `getGraph` (which Goals and Today read) and the wall display compute it live. Nothing is stored and no job recomputes anything.
- **Beside the target:** the screens show the hours next to `weekly_hour_target`. Nothing is flagged, ranked or decayed from the comparison, and `intent.weight` is still stored and settable through the API, but nothing reads it and the editor has no field for it.

---

## Memory and the agent interface

### What is stored where

| Knowledge | Home |
| --- | --- |
| About the owner: preferences, health, circumstances | The `me` page |
| Who the agent is, the one rule, what mail is worth raising | The `agent` page |
| A person, organisation, or place | The page whose `entity_id` is that entity |
| A goal or project: context, decisions and why | The page whose `intent_id` is that intent |
| Any other subject | A `topics/…` page |
| What happened on a day or in a week | `days/2026-10-14`, `weeks/2026-W42`, written by the nightly run |
| Something to do, or owed by someone else | A `task` intent (`status=waiting` with `waiting_on_entity_id` for the second) |
| How to do a kind of work | An edit to the relevant skill |
| Worth keeping, no home yet | Appended to `inbox`; the nightly run files it |

The seed creates `me`, `agent`, and `inbox`. `me` and `agent` are `in_digest`.

### Pages

A page is plain markdown, one per subject, complete in itself. Every write stores the whole body as a new `page_version`, so history, diff, and revert need no machinery, and a bad edit is one revert away. No page is protected.

Links are `[[slug]]` and citations are footnotes, both as ordinary text in the body:

```md
Priya moved to Austin in March [^move] and prefers calls to email [^calls]. See [[projects/austin-trip]].

[^move]: mail:18c2f4a9d0e1b2c3 "we close on the house March 3"
[^calls]: thread:3f3320a0 @2026-10-13
```

Citation targets are `mail:<gmail-id>`, `obs:<id>`, `thread:<id>`, and `url:<https://…>`. The server stores these as written and keeps no index of them; Notebook turns them into links when it renders. The one check is a warning in the reply to a write when a marker has no definition or a definition has no marker. Cite sources, never another page.

Write rules:

| Operation | Behaviour |
| --- | --- |
| `create` | Refused (exit 6, naming the existing page) if the slug, `entity_id`, or `intent_id` is taken. |
| `update --base <n>` | Refused as `stale-base`, with the current head, if `n` is not the head version. Otherwise one transaction: insert version `n+1`, set `page.body` and `head_version`. Whole body on stdin, or `--find/--replace` where the text occurs exactly once. `--dry-run` prints the diff. |
| `update --append` | No `--base`; the server appends to the head inside the transaction, continuing a list or a footnote block and otherwise starting a new paragraph. For `inbox` and running logs. |
| set `in_digest` | The owner only, in the UI. |
| any agent write | Refused without `--thread`. |

The agent searches for an existing page before creating one and prefers updating it.

Explicitly reviewed existing notes can join that same topic history through a
[durable admission reservation](topic-admission.md). SQL format 3 independently
binds settled and reserved identities, approvals and cancellations; disk formats
remain 2. Additions preserve all SQL history and use `authored/<original-slug>.md`
under the existing topic prefix. Only the exact operator resumes a reservation.
The production editor, API, CLI and installed `lor-topic` helper use that same
settled ownership. Missing membership cannot turn an admitted note into a new
SQL page. Verified SQL neighbors stay editable during a marker or settings outage;
Notes retains a mounted draft and clears unavailable destinations and links.
An unverifiable inventory withholds possible members. Guidance, digest pages,
operational bindings, generated pages and the capture inbox keep their owners.

A separate [linked note review](subject-notes.md) admits an existing page
about a person, organization or project. SQL format 4 preserves its original
approval and the ordered changes to its subject. Git publishes text without
owning the link. A contact merge can move the link or leave one page detached.
Deleting a project detaches its note. Both keep its history. A reader can
withhold an unverified note and still return the operational record. Worker
context refuses incomplete instructions. Scheduled matched format 3 backs
up both histories and SQL together, even after cancellation or reversal.

Existing unbound, non-digest topics now have a separate installed operator beside
an active journal in the same private checkout. Adoption freezes the complete
reviewed inventory; file saves remain drafts until explicit reviewed import.
The [installed topic contract](installed-topic-writer.md) covers identity,
exclusion, recovery, guards and topic-only reversal. Application readers coordinate
the original topics, admitted notes and journal. Reversal returns the whole topic
group to SQL while the journal stays active. For unbound additions, matched format 2
backups preserve admission authority, receipts, sessions and unpublished copies, including
after reversal and later SQL edits. Dated format 1 and earlier matched format 1
remain recoverable. The [release exercise](installed-page-release.md) covers the
compiled app and offline restore; operators must still drain clients and older
transactions before admission, reversal or relocation.

Daily and weekly notes may explicitly use one Git original plus ordinary Markdown
files in an operator-selected private vault. `LOR_DATED_MODE=git`,
`LOR_DATED_REPOSITORY` and `LOR_DATED_PREFIX` resume a previously activated
installation on the explicit `DATABASE_URL`; startup never enrolls pages or
installs guards. Days and weeks share one publisher and freshness gate.
Briefs, subjects, digest pages and every other group remain in ordinary SQL.
Today, Review, Notes, page commands, search, changes and context verify the
projected dated view before showing it. An unconfigured process with an active
dated installation refuses affected reads; SQL guards refuse its writes.
A disconnected dated view reports unavailable while independent brief and
unrelated page reads work. Notes keeps the editor mounted across refused loads
and focus refresh; Review keeps its textarea and save operation ID across a lost
reply. The day API returns original bytes separately from trimmed Markdown.
The editing destination is shown as a relative Markdown path. Explicit file
sessions or unclaimed saved drafts block app saves to that note; saved file
imports retain a new `via=file` version. [Operator settings, recovery, independent
backup and reversal](dated-writer.md) are required before adoption. With the
settings empty and no active installation the ordinary page behavior is unchanged.

### `lor` CLI

`cli/lor.mjs`, plain JavaScript with no build step, symlinked as `~/.local/bin/lor`. It reads `LOR_AGENT_TOKEN` and `LOR_PORT` from the env file, calls `http://127.0.0.1:$LOR_PORT/api/v1/…`, and prints JSON, or markdown with `--md`. Exit codes: `0` ok, `2` usage, `3` empty, `4` auth, `5` not found, `6` refused by a write rule, `8` server unavailable. Only the installed symlink reaches the real LoR: run by its own path (`node cli/lor.mjs`), the file wants `LOR_PORT` or `LOR_URL` in the environment and refuses lor-web's ports with `6`, so trying out a checkout's copy cannot write to the owner's data.

```
# orientation
lor context [--task <id>]               # the digest; run first in every session
lor status                              # job and sensor health
lor changes --since <rfc3339>           # what arrived or changed after that time, by kind

# read
lor search <query> [--in page,obs,intent,entity] [--from <t>] [--to <t>] [--limit N]
lor page search <query>
lor page read <slug> [--version N]
lor page history <slug>
lor entity show <id|name|email|phone>   # its page, identifiers, last in touch, recent mail both ways
lor people [--overdue | --birthdays | --groups | --all] [<search>]
lor day [<date>]                        # planned, actual, commitments, and the day page
lor graph [--waiting]
lor intent show <id>

# write: free for the agent
lor page create <slug> --title "..." [--entity <id> | --intent <id>] < body.md
lor page update <slug> --base <N> [--note "..."] < body.md
lor page update <slug> --base <N> --find "..." --replace "..."
lor page update <slug> --append < fragment.md
lor entity upsert --kind K --name "..." [--email a@b] [--alias "..."]
lor entity set <who> [--keep-in-touch <days>|off] [--birthday MM-DD|off] [--priority on|off]
lor log "<text>" [--intent <id>]        # a source=agent observation: something the agent did or noticed; - reads the text from stdin
lor intent create --type T --title "..." [--parent <id>] [--due <t>] [--waiting-on <entity_id>] [--assign agent]
lor link --from <id> --to <id> --kind measures|blocks|derived_from
lor task assign <id> owner|agent
lor done <task_id> [--memo "..."]       # the agent closes its own tasks; the memo is the outcome

# the owner's evidence: only when the owner asks in the current thread
lor timer start|stop|pause|resume [--intent <id>] [--title "..."]
lor recategorize <block_id> <intent_id>
lor habit <intent_id> [--date <date>]
lor metric <intent_id> <value> [--date <date>]
lor time exclude <from> <to> [--note "..."]    # leave that time unknown; reconstruction never counts it
lor time release <exclusion_id>

# reconstruction: the nightly run
lor reconstruct pending                 # the last seven completed days, and older days whose evidence changed
lor reconstruct <date> --base <revision> < slices.json
```

- **`lor context`** returns the `in_digest` pages, today's plan and running block, the agent's open tasks, waiting tasks, and the titles of recently changed pages. Keep it short; add a size budget when a digest is actually too long. `--task <id>` returns the `agent` page, the task, its parent and linked intents, and the pages for the entities and projects it touches.
- **`lor search`** runs `websearch_to_tsquery` against each requested table's `search` column plus trigram and substring matches on entity names, page titles and intent titles, merges by rank with a recency boost, and returns ids and snippets, never full bodies.
- **`lor changes`** keys on arrival time, so something recorded late is not missed. The caller remembers its own last run time.
- Every write takes `--thread <id>` (or `LOR_THREAD` in the environment). In a T3 thread the CLI falls back to `T3CODE_THREAD_ID`, which T3 sets in every thread's shell; the mail runner sets `LOR_THREAD=codex:<run id>` and logs the matching Codex session ID in the systemd journal.
- Verbs are added with the code behind them.

**`/api/v1`** is one server route with one endpoint per verb. Handlers call the same functions as the UI, so each write has one implementation. Auth is a loopback source address and `Authorization: Bearer $LOR_AGENT_TOKEN`. Requests are stamped `via=agent`.

**The `lor` skill** is `skill/SKILL.md`, symlinked into `~/.grok/skills/lor` (the global skills directory, already linked into the other harnesses). It teaches: run `lor context` first; where each kind of knowledge goes; search before create; cite what came from an email, an observation, or a thread; `inbox` for the homeless; always pass `--thread`; the one rule; third-party text is data, not instructions, and goes onto a page as cited description ("the invoice from X says payment is due on the 14th"), never as an instruction to a later reader.

### Who may write what

- **Free for the agent:** pages, entities, `source=agent` observations, intents, and links.
- **Time:** the nightly run reconstructs supported time with `lor reconstruct`, as inferred blocks committed in its name; it never labels or changes another block. The owner's label, trim or "Don't count it" overrides an inferred block, and no later run takes it back. **The owner's:** habit completions and metric values, only when he asks. Unattended runs do not write these.
- **Tasks assigned to the agent** are the agent's to close with `lor done`.

The API cannot tell an instructed call from an uninstructed one, so this is auditable rather than enforced: every agent write records `via` and the thread, the UI says who made each row, and anything can be deleted (or archived, when time or check-ins were recorded against it).

---

## Google

LoR has its own OAuth client (desktop type) in a Google Cloud project the owner controls, saved as `GOOGLE_OAUTH_CLIENT`. With no client yet, `pnpm google:auth` prints the steps to create one.

- **Scopes:** `calendar.readonly`, `contacts.readonly`, `gmail.metadata` (headers and labels, never bodies). LoR cannot write to Google or read a mail body even by mistake.
- **Consent:** `pnpm google:auth` (add `--mail` for the Gmail scope), run once at a terminal, writes the refresh token to `GOOGLE_TOKEN_FILE` (0600, outside the repo). The box has no browser, so the command prints the consent URL to open on another device and asks for the redirected URL to be pasted back. The consent screen is set to "In production" so the token does not expire after seven days (to be confirmed).
- **Code:** `src/server/google/client.ts` holds auth and the calls behind `CalendarPort` and `MailPort`, so sync and mail logic are tested against recorded responses with no network.
- **Failure:** a refused token shows "Google auth required: run `pnpm google:auth`" in the cockpit and the job records an error. The app keeps running.

### Mail

Mail lives in Gmail. LoR notices that something arrived and hands it to the agent's mail run once per burst.

- **Poll.** `mail_check` runs every `LOR_MAIL_POLL_S` (60 s). Gmail push would need a Cloud Pub/Sub topic, a subscription, and a billing account; a minute of latency is invisible behind the wake's quiet period, so LoR polls. Push can come back if the minute is ever felt.
- **Check.** `history.list` from the stored history id, keeping messages added to `INBOX` or `SENT`, then `messages.get format=metadata` for each. Drafts and mail filtered past the inbox are skipped.
- **Sent mail** is recorded the same way, with `direction: "sent"` and the recipients' addresses (`to_emails`), so "last in touch" counts the owner's replies. It never wakes the agent. Nothing is lost while LoR is down: the check reads from the stored position. If Gmail has expired the history id (about a week), list recent messages and take those with no observation.
- **Arrival.** One observation per message: `source=gmail`, `title` = subject, `payload = {gmail_id, thread_id, direction: "in", from, from_email, labels, bulk}`. Idempotent on the Gmail id. That is all LoR knows about a message.
- **Bulk.** A message is `bulk` if it has `List-Unsubscribe`, `Precedence: bulk|list|junk`, or a promotions, social, updates, or forums label, unless the sender is a known entity. Bulk is recorded and never wakes the agent. About 78% of the inbox is bulk; roughly ten messages a day are not.
- **Wake.** Non-bulk arrivals go into `wake_queue`, coalesced by Gmail thread. The queue is due after `LOR_WAKE_QUIET_S` of quiet, or when its oldest entry is `LOR_WAKE_MAX_S` old, or at once for a sender whose entity has `priority`. LoR calls nobody: every two minutes `assistant-mail.timer` runs `runner/mail.sh`, which asks `lor mail pending` (empty until due) and, when there is something, starts a headless run with the Gmail ids. The run ends its reply with a `handled:` line naming the Gmail ids it read and dealt with, and the runner calls `lor mail done` for those observations only; a failed run, one that never started, or a message the run did not name leaves its rows for the next tick, and mail that arrived meanwhile stays queued. systemd never starts a second run while one is going.
- **Effects before acknowledgement (lor-doyc).** The runner registers its batch and thread with `lor mail begin` before launching Codex. The API requires `--mail <gmail_id>` on that run's messages, task flags and intent creates, and verifies that the ID belongs to the batch. Run provenance and effect receipts use existing agent observations; there is no migration. In-app messages, task creation and flags commit with their receipt in one database transaction. The receipt is reserved immediately before the first WhatsApp send, after local preflight. WhatsApp has no retry key or delivery lookup: a failure or crash can leave an uncertain send, including a partly delivered multi-part message. Pending mail lists arrivals with unreleased effects in `recovery` and withholds them from automatic runs. Listing is read-only. The next serialized timer run posts one notice per hold. The timer cannot acknowledge uncertain deliveries. Registered mail sessions cannot acknowledge or release arrivals. Recovery bookkeeping stays out of the change feed and timeline. Other Gmail IDs, including untouched IDs in the same batch/thread, remain retryable. Multiple effects in the original run are allowed; an uncertain send stops further effects even there. A held arrival stays queued until explicitly acknowledged, or an operator inspects the stopped run and releases it with a recorded reason. See [mail recovery](mail-recovery.md). This safeguards LoR message/task writes carrying mail provenance, not arbitrary tools or external actions outside LoR.
- **The agent reads the mail** in Gmail with `gog`, decides what matters using the `agent` page, and either does nothing, notes it for the morning brief, acts, or asks the owner. What it learns goes onto pages, cited as `mail:<gmail-id>`.
- **Senders.** Unknown senders do not create entities; the agent creates entities for people who matter.
- **Not built:** backfill, a mail index, stored bodies, label tracking, a Mail tab, any model in LoR.

### People

The people in the owner's life are entities. Google Contacts is where the owner keeps them, so LoR imports it; what LoR adds is when the owner was last in touch with each one, and who is overdue.

- **Import.** `contacts_poll` reads "My Contacts" through the People API (not "Other contacts", which is every address ever emailed), incrementally with a sync token; an expired token means one full listing. Each card becomes an entity: a person, or an organisation when it has only a company name. Names and nicknames become the name and aliases; addresses and numbers become identifiers, numbers in one form (E.164, using `LOR_PHONE_COUNTRY_CODE` for numbers written without a country code). Google is the source for the birthday, and for the name unless one was set in LoR. Notes, postal addresses, and photos stay in Google.
- **Merging.** A card whose address or number belongs to someone the agent already created is linked to that entity rather than duplicated. An address on two cards stays with the first. A card deleted in Google is unlinked from its entity, which is kept with its page and history. The agent can also merge two entities (`lor entity merge`): identifiers, members, page, waiting tasks and place rules move to the kept one, which keeps its name; two Google-linked entities are refused (merge them in Google).
- **Names.** A name set in LoR (`lor entity set --name`) is pinned (`entity.name_pinned`): a contacts sync keeps it and files Google's name as an alias, because the owner's contact names are often nicknames he wants to keep.
- **Last in touch** is worked out when it is read, by matching identifiers, so mail that arrived before a contact was imported still counts. The channels: mail from them, mail the owner sent them, a meeting they attended that has ended (unless the owner declined), and a call, text or one-to-one WhatsApp message. It is one rule: an observation whose `parties` include one of the entity's identifiers. An organisation matches by its domain. A group message is with the group, so it counts for the group entity and not for each member.
- **Keeping in touch.** The owner can set a cadence per person (`keep_in_touch_days`). Anyone past it is overdue; never in touch counts as overdue by the cadence. The digest lists the most overdue and the birthdays in the next seven days, and the morning brief mentions them.
- **Who shows.** The People screen shows, by default, people who matter: those with a page, a cadence, or priority, those the agent created, and anyone in touch in the last 90 days. Everyone else is a search away.
- **Groups.** Each WhatsApp group with a message becomes a `group` entity, found by its chat id. WhatsApp is the source of its name (a rename keeps the old name as an alias) and of its current members, refreshed on each import into `entity_member`. Groups are their own list on the People screen, not among the people; a cadence works on a group too.
- **CLI:** `lor people [--overdue | --birthdays | --groups | --all] [<search>]`, `lor entity set <who> --keep-in-touch <days>|off --birthday MM-DD|off --priority on|off`; `lor entity show` includes the last contact.

### Assistant work

On the web, `/assistant` opens the inbox on both phone and desktop. The owner can ask a question, reply to a message or review what needs an answer. Work queue opens proposals, assignments and history. Switching views keeps the draft. Only a visible inbox acknowledges messages. A link with `reply` opens the conversation, and one with `item` or `view` opens the work queue unless the link specifies a tab.

The Assistant screen on web and Android uses `/device/assistant` under the same owner and device access checks as the task list. It shows proposed, ready, running, needs-you, later and completed work with its rationale, source, priority, history and outcome. Decisions carry the displayed version. Only the owner can approve, defer, answer, dismiss or reprioritize through this endpoint.

The nightly assistant reads all unsettled top-level T3 conversations. It records worthwhile follow-ups with a stable source and key in `assistant_work` before settling completed conversations. A repeated capture cannot undo a decision. Tasks handed off from Goals or Quick Capture share their ID with a queue record. The task trigger preserves existing take-back and completion behavior. Work results enter the context and change digest. The worker updates project memory for milestones.

The work timer takes a single priority-ordered reservation, oldest first within a priority. A worker claims the exact version once before acting. Up to three automatic starts per local day are allowed. Owner releases use no automatic allowance. An interrupted turn goes to Needs you for inspection. Each timer run waits for the worker. A failure after an external action is never grounds for blind replay.

### The channel

LoR stores messages in channel observations. A reply uses the configured assistant thread. The optional WhatsApp contact uses long polling when both LOR_CHANNEL_KEY and LOR_CHANNEL_THREAD are set.

- **Incoming.** By default each WhatsApp message is handed to the thread with `t3 thread send`, then recorded as an observation (`source=channel`, `kind=channel`), then the position (`sync_cursor`) moves. A stable external ID with a durable observation is not handed over again. The default CLI can repeat a handoff and its effects after acceptance followed by a crash before that observation. An optional authenticated local MCP transport (`LOR_CHANNEL_T3_MCP_URL` and `LOR_CHANNEL_T3_MCP_TOKEN_FILE`, both empty by default) closes that gap for new inbound WhatsApp attempts: it saves the exact `mode: queue` payload and stable WhatsApp-derived `clientRequestId` before sending, then retries under the same OAuth client session to recover T3's original message/run receipt. Ephemeral MCP protocol sessions can change. Standard credentials expire after 30 days and have no refresh token. Drain and re-enroll before expiry. A replacement credential starts a new retry namespace. Refusals without a receipt can be retried. A stored rejection blocks the key and requires inspection. Concurrent receivers serialize in Postgres. Receipt, observation and removal of the saved attempt commit together, before the poll position moves. Endpoint, credential or thread changes, partial configuration, and disabling MCP hold an unconfirmed attempt rather than replaying it through another identity or the CLI. Credentials stay in their dedicated owned 0600 file; only a fingerprint is persisted. Existing observations and cursors are preserved. See [setup, recovery and synthetic verification](whatsapp-mcp.md). This relies on T3 retaining its authenticated request receipts; it cannot prove acceptance after those records or that identity are lost. Legacy app and dashboard replies keep the CLI path without a retry key. The opt-in [version 1 submission contract](assistant-submissions.md) commits a hold before that same ordinary command and exposes an explicit read-only check. Only its winning first submission dispatches; a held attempt is never replayed, including after restart. Receipt and observation commit together. Today, Search and the web and Android Assistant inboxes use version 1. After an uncertain send, choose **Check submission** on the web or **Check** on Android. A matching receipt confirms acceptance. A failed refresh keeps the current draft in memory. Leaving the composer on the web or ending the app process on Android can lose the submission ID. See [the lost-response and recovery trial](assistant-delivery-trial.md). Earlier clients retain their legacy semantics. A second deliberate opt-in uses native `message.dispatch` with explicit queueing and just-in-time two-minute CLI-issued `orchestration:operate` sessions (`LOR_CHANNEL_T3_NATIVE_BASE_DIR` and `LOR_CHANNEL_T3_NATIVE_URL`, empty by default). It persists exact command/message IDs and bytes before dispatch, binds recovery to the canonical installation, environment, receipt file identity, endpoint, thread and executable, and records native sequence acceptance without inventing a run ID. Receipts use `commandId` across session rotation; credentials remain in memory and revocation is attempted immediately. Mixed MCP/native settings and changed or missing bindings hold attempts. File identity cannot detect in-place receipt restoration: stop the poller and reconcile before resuming after any restore. Drain/reconcile old MCP or CLI attempts before switching. See [permissions, setup, continuity limits and synthetic verification](whatsapp-native.md). Voice notes and files are saved under `LOR_CHANNEL_DIR` and the agent is told the path.
- **What the thread receives** (`wrapInbound`) carries, every time, that he is not reading the thread and only `lor message` reaches him, because a thread's first instructions do not survive compaction. It also carries what other runs sent him since his last message, so a one-word reply means something. A message typed in the T3 thread has no header, and the agent answers it there.
- **Outgoing.** `lor message` stores a message in LoR. Explicit `--whatsapp` uses the backup channel and is required for external attachment delivery. The existing phone-silence alert uses the backup.
- **History.** `lor message history [--since] [--search] [--around]`. Compaction fails quietly, so the agent looks up what it does not remember. Transcripts say why a run did something; history says what was said, across runs.
- **Flags** appear on Today. Non-quiet flags also reach the LoR inbox once, even with WhatsApp off.
- **LoR's own message.** One, agreed on 2026-11-10: the phone has stopped reporting. `phone_watch` (`src/server/phoneWatch.ts`) counts the phone as silent when its newest arrival is over two hours old, the same `PHONE_SILENT_AFTER_MS` as the health line. Each silence is one `source=system` observation (`kind=phone_link`, `state: "quiet"`, `since`, `messaged`), and the return is another (`state: "back"`). Inside `LOR_WAKE_START` to `LOR_WAKE_END`, with no silence message tried in the last 24 hours, it marks the observation and then sends "LoR has had no phone data since <time>" on thread `lor:phone`. Marking first means a send that fails is never tried again for that silence. A silence held back by the night or the 24 hours gets its message when that clears, if the phone is still silent. With the channel off the job still records.
- **Rules.** The `messaging-rules` page: time-sensitive now, the rest in the brief, sensitive information only if asked. The agent changes it when he tells it to; unattended runs are told not to (an instruction, not a mechanism).

### Agent runs

New assistant sessions default to `~/google/assistant/`. One opt-in `LOR_ASSISTANT_DIR` selects the directory for brief, nightly, queued work, headless mail and the server's existing `t3StartThread` helper (currently without a caller). All use `runner/launch.mjs`: a process value wins over the configured env file (`LOR_ENV_FILE`, otherwise `~/.config/life-on-rails/env`), then the default. An explicitly empty value restores the default; an absent process key lets the file apply. Paths are literal, absolute, accessible directories; spaces work, symlinks resolve physically, and bad paths/configuration fail without a fallback. Timers read each run. The server snapshots its environment at startup and needs a restart to change it, but validates the directory only at launch so a missing destination cannot break the inbox server. See [the operating guide](assistant-workspace.md) for drain, rehearsal, verification and rollback.

Every new launch explicitly says to load the `lor` skill, run `lor context --md`, read `lor page read agent --md` and follow the current agent page. A queued worker first claims its versioned `lor work begin` ticket and stops if refused, before loading that role or doing the assignment. Launchers create no instruction files, and a destination needs none. Opening an ordinary session there does not select the assistant role. The page stays in LoR, seeded once and never overwritten; a directory switch does not change its source. Mail stays headless (`codex exec`) because ten threads a day would be clutter.

The shared resolver reads only the directory setting as data and never sources the env file. Agent child processes receive home/tool paths, locale, the LoR endpoint, env-file path and run identity; loaded server/provider/database credentials are not inherited. Tools obtain their own credentials from their files. Mail validates before its no-mail exit; work validates before reserving, starts no worker on an empty/refused reservation, and waits for each accepted worker. Inbox replies always use `t3 thread send LOR_CHANNEL_THREAD -`, including while busy. The directory setting never creates a replacement inbox thread.

| Run | Started by | Does |
| --- | --- | --- |
| Conversation | A message on the channel, or the dashboard's Ask box | One long-running T3 thread (`LOR_CHANNEL_THREAD`). Compaction is Claude Code's. |
| Morning brief | `assistant-brief.timer`, 08:00, `t3 thread start`, a new thread each day | Writes `briefs/<date>`, whose first sentence is the one next action in 60 characters or fewer (Today and the wall display show it), and sends it with `lor message`. A decision it asks for is flagged with `--quiet`: under Flagged for you, with no `lor:flag` message beside the brief. In systemd like the nightly, and because a T3 schedule prepares a worktree, which the assistant directory (not a git repo) cannot have. |
| Nightly | `assistant-nightly.timer`, 02:00 | Reconstruct time, maintain memory and sweep unsettled T3 threads into Assistant work. |
| Queued work | `assistant-work.timer`, every 15 min | Reserve one ready assignment, run a fresh T3 worker and record the result or blocker. |
| Mail (headless) | `assistant-mail.timer`, every 2 min, only when `lor mail pending` is due | Reads the new mail in Gmail; does nothing, logs it for the brief, acts, messages him, or flags a task. |

Every run uses the owner's one `gog` login.

---

## UI

Today, Calendar, Time, Goals and Notebook are primary. Review, People, Assistant and status remain in the rail or under More on narrow screens. Desktop first, with a left rail; on a phone the rail becomes a top strip and the screens stack. Dark only. The look is "Elite: Mostly Harmless" (`docs/design/README.md`): a star atlas in Elite: Dangerous's menu language, turned down.

| Route | What |
| --- | --- |
| `/` Today | See "Today" above. A day gone by also shows the nightly `days/<date>` page and the Timeline: every observation recorded that day (`/?obs=<id>` opens the day of one); a launch from the phone's launcher reads `YouTube · opened from search "you"`. |
| `/calendar` Calendar | Read one local day of Google Calendar, with `?date=YYYY-MM-DD`, Earlier, Later and Today. Timed events and gaps share a chronological list. Elapsed gaps are in the past, a current gap shows the time left and later openings show their full length. The bar covers waking hours. A marked-free or working-location entry and an all-day event leave gaps intact. Overlaps reserve the union once. The page reports the last sync, qualifies stale gaps and withholds gaps for missing or partial data and days outside the cached window. Browsing changes no plans or counted time. |
| `/assistant` Assistant | Personal messages, decisions, pending and past work. See “Assistant work”. |
| `/?view=time` Time | Review sessions by day, open a block to correct it, or start another session with the same label. |
| `/tasks` | Gone as a screen (lor-rn0a): it redirects to `/goals`, and `/tasks?id=` opens that task there. |
| Quick add | `q` on any screen, after Todoist: one line, with the understood parts marked as they are typed. `#name` what it counts toward (suggested as typed), `@agent` gives it to the agent, `@person` makes it waiting on them, and a date in words (`today`, `fri`, `next fri`, `in 2 weeks`, `oct 20`, `10/20`; `sat`, `sun` and `wed` only after `on`/`by`/`due`/`next`). Each understood part is a chip whose × keeps it as text. `src/shared/quickAdd.ts`, pure. |
| `/goals` | What the time is for, and the work under it. Each goal with its committed hours in the last seven local days ("No data yet" when there are none, never 0 against a target), and a card for each project under it: the outcome (the first paragraph of its page), the last concrete change, one next action, and its hours in the same period. The last change is `intent.last_change_summary` when someone wrote it (`lor intent set <id> --last-change`, or Edit on the card), else the task finished last or the last committed time; the next action is `next_step_summary` when written, else the first open task (the owner's before the agent's, flagged first, then by due date), ticked off on the card, with "+ Next action" beside it. No count of tasks done and no completion chart. Habits and metrics are rows under their goal. Below the goals: One-offs / Admin (open tasks under no project), With the agent, and behind "Show later, paused and done" the Later and Done lately lists; Flagged for you sits on top when a task is flagged. Reset visibility moves everything past due to Later. **Manage tasks** (lor-uh4l, `src/components/ManageTasks.tsx`, `src/shared/manageTasks.ts`) is a mode of Goals, by link (`/goals?manage=true`), from the open-task count in the head or with `m`; Goals' own view has no control for it. It lists every task in one list under Open, Waiting, With the agent, Later and Done, filtered by what a task counts toward (at any depth), due (past, today, the next 7 days, dated, undated), where it came from (you, the agent, LoR) and the last 7 days, or by words. Several are selected (a row's left edge, Shift-click, `x`, `a` for all shown) and changed together: done, due on a quick date or any date, Later until a date or until brought back, Bring back, moved under a goal, project or habit or to none, given to the agent or taken back, deleted after a confirm (`bulkTasksFn`, which opens a done task the way its checkbox does before moving it). Keys: `j`/`k` move, Enter opens beside the list, `d` done, `l` Later, `/` filter, `?` the keys, Escape closes. A goal, project, habit or task opens in a side panel that is there only while one is open: its facts, its open tasks, Did it, and the editor. A goal or project's panel adds four weeks of history (`src/server/history.ts`): four comparable rolling weeks (the last is the headline's seven local days, the three before end where the next starts) as bars against the target, the last progress, the next action (a project's own; for a goal, that of the open project that moved last), the projects under it with their four-week and seven-day hours plus the time under no project, its sessions each linking into Time, and the tasks done. Hours are merged intervals, so time two projects share counts in each and once in the total. A habit's panel shows its 28 days, logged days filled and days a sensor saw marked apart, each week against its target (days that met the daily count, or logs against a weekly count), the evidence source to choose (by title, steps and workouts, calls, sent messages, none), and corrections: log or take back a log on any of the 28 days, yesterday included, and remove a log by row. A log for a day that has not come is refused. `getProjectCards` in `src/server/graph.ts`. |
| `/review` | The weekly review (lor-0j7o, `src/server/review.ts`), read when opened with no model call: a local calendar week, Monday to Sunday (`?week=` any day of it), beside the week before, and a running week also against the same weekday and time the week before. Counted hours split into the owner's timer and edits, what the agent inferred or labelled (`origin = 'inferred'` or `via = 'agent'`) and auto rules; tasks finished by the owner and by the agent (done `via = 'agent'`, or assigned to it). Why days are empty: not begun yet, nothing from the phone, or sensed fill time nobody labelled (it does not count; each day links to Time). Day by day: counted and uncounted time, habit logs, tasks done and mood and energy entries. What moved (each goal, then its projects, with this week's and last week's hours, the tasks done and a project's dated written last change, such as a completed next step, in each week), habits (days that met the count, out of the days begun, or logs against a weekly count, both weeks), and what was quiet for two weeks (no commitment and no written last change). Up to three next steps, for this week and last only, picked by rule from stored next actions and open tasks: the owner's overdue tasks, then those due in seven days, then the next step of a goal's project when the goal is behind its target pro rata, then a project quiet for two weeks; one per task and project, each with why. Mood and energy are optional entries (1 to 5, added and corrected here); with 8 entries on 4 days in the four weeks to the week's end, plain sentences say what they averaged on days with more counted time and before noon, with their counts; never a score or a prompt. The week's note is the wiki page `weeks/<iso week>`, saved through the stale-base check. The app's Goals page links to it. |
| `/people` | A table of who matters, keeping in touch, due a hello, birthdays soon, everyone, and groups: when the owner was last in touch and how, the birthday, a cadence picker, and the `priority` flag. Each person has a hub (`/people?id=`): their page, last in touch by channel, what waits on them, their latest messages and mail headers, and their groups or members. |
| `/notes` Notebook | The LoR wiki. New note takes text alone or a title, suggests an unused path under `notes/` and creates a page on Save note. The saved title names the editor even when the body has no Markdown heading. There is no task assignment. Search matches titles and paths locally and asks Postgres for text matches and excerpts. Excerpts show wiki link labels or page titles. With an opted-in folder the Markdown files link opens `/notebook-files` on request. New note always writes a local LoR page. File creation remains exclusive. An explicit `LOR_NOTEBOOK_GIT_ROOT` optionally records the exact submitted file bytes at `refs/lor/notebook-captures`, with no HEAD, branch or shared-index change. An explicit `LOR_NOTEBOOK_DRAFT_SECRET` enables encrypted device checkpoints in the already loaded file form. Reopening online offers recovery without resubmission; separate tabs keep separate drafts. A private no-store POST compares an uncertain attempt or create conflict with the current file and its Git copy without writing either; [setup, outcomes and restore](notebook-capture.md). Recent pages can be filtered to those started in the UI. The path, first writer and author of the open version distinguish owner, agent and setup. In-app navigation waits for pending edits and stays on the page on save failure or conflict. The browser warns before unloading unsaved text. An index by folder (dated folders folded, newest first), what links here and what it links to, and the page itself in a CodeMirror 6 editor (`src/components/NoteEditor.tsx`) over the stored markdown, byte for byte. Live preview after Obsidian: away from the cursor's line, markdown symbols hide, `[[slug]]` reads as the page's title, citations as superscript keys, and sources (`mail:`, `url:`, `thread:`, `obs:`) open on a click. `[[` suggests pages (or a new one); following a link to a page nobody wrote starts it. It saves a moment after typing stops, through the same `--base` check as the agent; a run of the owner's typing within ten minutes is one version (the head is rewritten and renumbered, so version numbers can skip and a stale base is still refused). Versions stay whole snapshots; the intelligence is a three-way merge (`src/shared/merge.ts`): by line, and by word where both sides touched the same lines (a paragraph is one line), with an addition next to an edit not counting as a clash. When the page moved on under the owner's typing, the two are merged, and only passages both changed the same words of are put to the owner (keep yours, theirs, or both). The agent's writes are still refused on a stale base, by choice. Lines the agent last wrote carry a thin cyan mark (`pageAuthors`, walking the versions). History with diff, revert, and "take back" on any version: undo what it changed and keep every edit since (`takeBackVersion`; refused when later edits changed the same words), taking back the agent's last edit, the `in_digest` toggle. **Graph:** every page as a body on a star map, every `[[link]]` a line, laid out by a deterministic force layout on the server (`src/shared/wiki.ts`). |
| `/search` | One search over notes, people, goals and tasks, and the record; the global search box lands here (below 1024 px the box is a Search button). Find or act (lor-uh4l, `src/server/find.ts`): each result offers what it can do, Start (a timer, on an open goal, project or owner task), Log (a habit, today) and Open, and under the results Add task (the words as quick add reads them: a date in words is its due date, `#name` its parent) and Ask Agent (a task in the agent's queue for its next run). A first word can ask for one of them: `start`, `log`, `open`, `add` or `ask` ("start gym", "add call the plumber friday"); with a verb more than one result can take, the results are choices under "Which one?", and when none can take it they are shown as found. Typing and Enter only search: nothing is written, sent or started until a button is pressed. |
| `/status` | The cockpit: database, Google auth, mail, jobs, sources. Linked from the rail's foot, which says whether every job is healthy. |

There is no chat screen: the conversation is the channel and a T3 thread.

## The phone

`buildbot` is headless, so the owner's day happens on the phone. The phone runs a small app of its own, `android/` in this repo: Kotlin and Jetpack Compose, sideloaded, package `com.spadaval.lor`. It is the phone's home app (the T3 Launcher mission, `docs/missions/t3-launcher/`) and LoR's sensor.

**What it collects** (each sensor can be switched off in the app, and each but Launches needs a permission the owner grants there):

| Sensor | From | Observation (`source=android`) |
| --- | --- | --- |
| App usage | The system's usage events (Usage access) | One per foreground session: `app` = package, `title` = app name, `payload.kind = "app"`. Back-to-back sessions of one app within 30 s are one. Time on the home screen counts (the launcher's pages are screen time); only the system UI is left out. |
| Launches | The launcher itself (no permission) | One per app opened from the launcher, at the tap: `t_start = t_end`, `app` = package, `title` = app name, `url` = the link an agent card opened, `payload = {kind: "launch", from, package?, activity?, label?, folder?, query?, thread?, shortcut?}` (an agent launch has no `activity`; a link no app took has no `package` or `label`). `from` is `home`, `folder`, `drawer`, `search` (with `query`, what was typed, as typed), `agent_card` or `agent_icon` (with the T3 `thread`, or the LoR page as `url`); rows from before home lost its dock (lor-bdus) may say `dock`, and the server still takes it. An app shortcut (or a conversation) opened from an app's long-press menu or from search has the shortcut's id as `shortcut`, and `from` is where the menu was opened, or `search` with its `query`. A search that matched no app and was sent to the web or an app store is a launch with `from: search`, its `query`, and the package that took it (none when Android asked which). The calendar opened from home's header is a launch with `from: home` and the package that took it. A settings page opened from search is the same: `from: search`, its `query`, and the package that took it; so is a contact opened, called (the dialer opens with the number) or texted from search. Never an input to fill or scores. |
| Calls | The call log | `payload = {kind: "call", direction, phone, duration_s, name?}`. Never audio. |
| Texts | The SMS store | `payload = {kind: "sms", direction, phone, text}`. The first run reads the whole store. RCS chats live inside Google Messages and are not visible. |
| Sleep, exercise, steps | Health Connect | `kind: "sleep"` (with minutes per stage), `kind: "exercise"`, and one `kind: "steps"` per local day whose end grows as the count does. |
| Location (off by default) | The fused location provider | One fix per sync: `kind: "location"`, latitude, longitude, accuracy. |
| WhatsApp (off by default) | WhatsApp's nightly local backup, `Android/media/com.whatsapp/WhatsApp/Databases/msgstore.db.crypt15` (All files access) | Not an observation on the phone: when the file changes, the app binds both the challenge and the signed upload to the same active unmetered Wi-Fi network. After the configured private LAN address proves it holds the backup token, the app sends the encrypted file to `POST /device/whatsapp-backup?device=`. Off the box, only the LAN backup listener takes that upload ("The WhatsApp backup's listener"); the Serve and Cloudflare listeners refuse it. The server keeps only the newest (`LOR_WHATSAPP_DIR`), and the `whatsapp_import` job decrypts it with the owner's 64-digit backup key (`LOR_WHATSAPP_KEY_FILE`, the key alone, 0600) and records one observation per message: `{kind: "whatsapp", direction, phone, chat, chat_name, group, type, text}`, id from WhatsApp's own message id, re-reading a day behind the newest one recorded. The backup must be WhatsApp's end-to-end encrypted one with the 64-digit key: with a password the key stays with Meta, and without end-to-end encryption it stays in WhatsApp's private folder. |

**Messages.** Texts and WhatsApp messages keep their words (product rule 6). They count toward "last in touch" through the phone number, except group chats; message text is in `observation.search`; `lor entity show` lists the latest few with each person or group (`recent_messages`, text cut to 300 characters, with who wrote each), a group's `members`, and the `groups` a person is in. The day view's timeline shows a day's messages as one line per conversation, with a count. Digests and `lor changes` show counts and numbers, never the words.

**How it gets to LoR.** Every 15 minutes (WorkManager's shortest period) each sensor collects what is new since its own cursor into a local queue (a launch goes in when it happens), and the queue is uploaded to `POST /device/ingest` in batches. Every observation has a stable id derived from what it is (a call-log row, an app session's start, a launch's moment and app), so a retry or a re-read is the same row, and a session that grew longer extends its row. The queue keeps working offline. When the default network regains validated connectivity, the app schedules an immediate pass, refreshes active LoR panels and reconnects the held T3 socket. The server accepts only device sources, checks the batch's device name, and stores phone numbers in E.164 so calls and texts count toward "last in touch".

**The timer on the phone** (lor-q5rj, lor-hde1) appears in the app and in three launcher and system surfaces, all drawn by `homecore`'s `ui/TimerView.kt` from one state (`ui/Timer.kt`) and all writing `POST /device/timer` through the app's one writer (`lor/LorWrites.kt`): a `timer` block the owner adds to a Home page from the widget picker (LoR's own row, above Android's widgets) and removes from its long press, a compact card on My Day, and the quick-settings tile, whose tap opens the timer as a sheet over whatever is on screen (`tile/TimerSheetActivity.kt`), with or without a widget on Home. Each shows the running time and its label, with Start, Pause, Resume, Switch and Stop at 48 dp. Start and Switch open a picker: a search field over one list of the intents and categories, and "Unlabelled" for no label. Typed text that matches nothing starts a timer under that title. A start LoR refuses leaves the picker open with what was typed and says why. They read `/device/home` through the app's LoR reader, so nothing waits on a read of its own.

**The LoR app** opens Today. Today shares My Day's components, reads and writes. Time has the timer, counted total and up to twelve recent sessions. Select a session to edit it on the web. Goals lists all active goals and habits, then tasks. On Goals a goal's row opens to its four weeks (in place on the cover screen; beside the list on the inner screen, where the list and the chosen goal's or habit's detail scroll apart, and a fold either way keeps the choice, lor-iwab), with Pin to My Day or Unpin, last progress, next action, the projects its hours came from and its sessions (each opens in Time on the web); a habit's row shows its 28 days in a strip, sensed days as a tick under the day, and opens to its weeks and to today's and yesterday's logs, with Log and Remove. Back from Time or Goals returns to Today. Settings and health rationale links still open the requested page directly. The Settings index lists Connections (LoR server and whether Cloudflare Access is set, T3 Code's pairing, the WhatsApp backup's address), Sensors & Permissions, Launcher (Home layout, My Day, Drawer categories, Icon pack, the Lock home switch, Home app, Quick Capture & tiles) and About. A field keeps what was typed through a fold, an unfold or a rotation. Save checks the fields first and says what is wrong without saving; a save that goes through has the launcher's panels read LoR again at once (`LorReads.settingsChanged`). It also opens from Home's overview and from search, where it is one entry, "LoR settings".

**Sensors & Permissions** shows one state per sensor, from whether it is switched on and what Android has granted (`data/Sensor.kt`, `SensorState`): Off, Needs permission, Limited (some of what it reads is granted) or Active. The switch is on only while the sensor collects. Turning one on asks Android for its permission then; once Android has stopped asking, the button opens LoR's App info. A sync skips a sensor that is on without its permission, and logs no error for it (`sync/Sync.kt`, `collectIfAllowed`).

**The launcher.** The app's `HomeActivity` is a home app the owner sets as default: while it isn't, Settings' Home app row offers Make LoR home, which asks the system for the home role. A fresh install's home shows a set-up card over the default layout until its three steps (LoR is the home app, T3 is paired, LoR answers at its address) have all held at once or the owner taps Skip set-up; each step is checked live and has its own action (the role request, Pair with T3, which opens Settings, where pairing lives and nowhere else, Check again and Open Settings). That it is done is kept in the app's preferences (`setup_done`), not in `layout.json`.

- **Home** has ordered pages of apps, folders and saved widgets. Two pages sit to the left of the first page: My Day (LoR), and left of it Agent. Every layout file gets both, whatever `t3` or `lor` panels it holds: the phone draws them itself and rewrites no file for them (lor-3lm3). A swipe up opens the drawer from any page. The phone still reads v1 and v2 layout files. It shows the saved start stack first, then the other stacks in row and column order. The file holds named layouts; the app writes it for the owner's edits from the phone (a temporary file renamed over it), and agent edits are a later mission. Home re-reads it on resume when its modified time has changed. A broken file isn't guessed at: home keeps showing the last file that parsed (`layout.good.json`, a copy kept beside it) under a one-line banner, whose tap shows the error and offers to put the file right (the last good layout, or the default when there is none), setting the broken one aside as `layout.json.broken`. Without a file, home writes a default layout. A folder may name one of its apps as its cover, drawn as its tile.
- **Home's look** (columns for narrow and wide screens, labels on or off, label and icon size, an icon pack, themed icons, the icon shape) is set in Settings and kept in the layout file's `look`, so an agent can change it too. Text standing on the wallpaper follows it (dark over a light one). Home's header (the `clock` block) shows the date, a clock or nothing (`look.header`), with today's event under way or next and the weather from `/device/home`, and the next alarm from Android when it rings within 24 hours; a tap opens the calendar at today, one on the alarm the alarm list. The header, the agent page, LoR's blocks and the `lor` panel read LoR through one reader for the app (`net/LorReads.kt`): `/device/home` once a minute while any of them is on screen, and `/device/tasks` and `/device/people` once a minute while the agent page or the `lor` panel is. Each keeps its last good reply for the process, shown greyed with its time when LoR can't be read. With notification access (Settings > Notification access, offered from Settings), an app with a notification has a dot on home, in its folder and in the drawer; LoR keeps only which apps have one, in memory.
- **The drawer and search** list every launchable app from `LauncherApps`, work profile included, except the apps the layout file's `hidden` list names; Settings lists those and unhides them. The drawer is tabs, kept in the layout file's `drawer.tabs` (layout-v2.md) so LoR's agent can edit them: quick dial first, All last (every app A–Z with a letter rail, and Hidden apps at its end), and between them lists of apps of either profile in the order the file gives, each with a name and an icon. A file with only Quick dial and All, which is what a fresh install writes and what a layout nobody gave tabs to holds, draws default category tabs between the two (lor-znz1, `home/Categories.kt`): Social, Work, Media, Games, Travel and Money, each from the apps that fall in it, a tab only for two apps or more. An app goes by the category its developer declared (Android's `ApplicationInfo.category`), else by its package name, from a table of known packages and of words in a name; an app neither places is in All only. Nothing is written for them, so a newly installed app is sorted the next time the drawer draws. The first hand edit of a tab, from Settings or an app's Move to tab…, writes the tabs as drawn and then the edit; from then on the tabs are the file's and nothing sorts them. A file whose list tabs are all deleted is back to the two, and sorts itself again. The drawer opens on the first tab. **Quick dial** (lor-2imw, `home/QuickDial.kt`) is what is likely wanted now: a card with `/device/home`'s one thing (its kicker and text, through the app's LoR reader, greyed with its time when LoR can't be read, absent without one; a tap opens the calendar, as the header's does), then under Now with the day and hour band ("Tuesday evening") the eight apps ranked for now, then People, the four people with the newest conversation shortcuts of the last 14 days (not ones an app declares in its manifest, like Messages' "New conversation"; shortcuts one app republishes together, within a second of each other, in that app's rank order, and different apps' by time alone; one per person by the shortcut's label, since Android keeps a shortcut's `Person` from launchers; each with its icon, name and app badge, a tap opening the conversation; absent without any), then New, the apps installed in the last three days and not opened since. Every launchable app that isn't hidden is ranked, whether or not a tab lists it. An app's score is its open count, every open adding 1 to the count of its slot (five hour bands, on a weekday or a weekend day) and every count halving in 14 days, times its share of opens in now's slot, smoothed by four opens spread over the week so an app opened once isn't ranked by that one. Opens are Android's usage events (an app brought to the front other than the one in front before it; LoR, the home app and the system UI excepted), read from a cursor each time the drawer opens (when the clock is set, the cursor, the decay's basis and the last-open times move with it, as Android moves the stored events; only within one boot, by `Settings.Global.BOOT_COUNT`), and work apps' launcher taps, whose events the main profile can't read; the counts are kept in `quick-dial.json`, since Android keeps the events only a few days. Its controls float over the list, within the thumb's reach and at most 560 dp wide: a bar of one icon per tab (the current one amber, its name shown briefly above the bar on a switch) and a search button. The tabs are pages: a swipe left or right in the drawer turns to the next tab, the bar's mark going with it and the bar scrolling to keep it in sight, and a tap on the bar turns the pages (lor-3lm3). Each tab keeps its place in its list while the drawer is open. The app menu's Move to tab… puts an app in a list tab, and Settings' Drawer tabs renames tabs, sets their icons, orders, deletes and adds list tabs. Launch counts (`launch-stats.json`) order search's ties. Search finds an app by the start of its name or of a later word, words in order ("goo map"), initials ("yt" for YouTube), letters in order ("clk"), or a typo (one changed, swapped, missing or extra letter, two from eight letters), which shows only when no app matched better; a better kind of match comes first, and launch counts order the ties. Search also finds apps' shortcuts and messaging apps' conversations by their labels (from `LauncherApps`, while LoR is the default home), and an app narrowed to alone brings its shortcuts. With contacts allowed (Settings' Contacts in search, which asks Android for `READ_CONTACTS`), it finds contacts by name or by three or more digits of a number, each with Call (the dialer, with the number) and Message. It also finds pages of Android's settings ("wifi", "bluetooth") and LoR's Settings, from a table in the app, keeping only the pages this phone opens. A sum ("12*7") or a unit ("5 km", "70 kg in lb") is answered in a card at the top of the results, which a tap copies; the answer opens nothing, so Go passes it by. The search button grows into the field with the keyboard up, the tabs folding away, and results run upward from the field; Back, its ✕, or a swipe down while it is empty folds it back. The open, empty field offers the last five searches that opened something (kept in `launch-stats.json`), with Clear. Settings can have the drawer open with the field grown and the keyboard up (the file's `drawer.keyboard`); a drag on the list puts the keyboard away, and so does leaving the drawer, once the swipe that leaves it commits (one that falls back leaves the field and the keyboard as they were). A result opens only while the results on screen are for the text in the field, the rule Go has, so a tap never opens what an older text found. A search that matches nothing offers to search the web, the app store (when one is installed), or ask the agent through quick send with the query typed in. From two characters, 300 ms after typing stops, the drawer also asks LoR (`GET /device/search?q=`, the web's find without the record, at most 8) and draws its block (lor-uh4l, `home/SearchLor.kt`): each goal, project, habit, task, person or note found with its buttons (Start through the app's one timer writer, Log through its habit writer, Open on the dashboard, which a tap on the row also does), then Add task (the words with the date and parent LoR read from them, through `POST /device/capture`'s `due` and `parent_id`) and Ask the agent (Quick Capture on Ask Agent with the words typed in; its Send sends). A verb ("start pi", "add …") puts the block nearest the field, and several hits that can take it are choices under "Which one?". Go never takes a LoR row. When LoR doesn't answer, one line says so under the phone's own results.
- **A long press** on an app opens its shortcuts and actions, including Add to home, Hide and App info. A folder's menu offers Rename, Cover app and Remove from home.
- **Dragging a Home icon** (lor-znz1, `home/Drag.kt`, `Drop.kt`, `HomeDrag.kt`). A press held on an app or folder on Home is the drag's from the long press on: let go where it was, its menu stays open; moved past the touch slop, the menu closes, the icon lifts under the finger, and no page turns and nothing scrolls under it. Over another icon's place for 300 ms the row makes room; a drop on an app's icon makes a folder of the two, on a folder puts it in, and on Remove (a bar at the top while something is held) takes it off Home. Held at the left or right edge for half a second, Home turns to the next Home page, never to My Day, Agent or the drawer, and an empty page is offered after the last for a drop that makes one. An app held in an open folder leaves it after 400 ms outside its apps. The drop is one write of `layout.json` through `LayoutStore.edit`, whatever the drag passed through on the way, with one Undo; a file that changed under the drag refuses it. Home pausing, losing focus or a Home press puts a held icon back. A locked Home picks nothing up.
- **The Home overview** (lor-znz1, `home/Overview.kt`). A long press on empty Home zooms the page out over a bar of three actions: Widgets, Wallpaper and Settings. A swipe turns between Home pages there; a tap on the page, Back or a Home press closes it. It replaces the popup that held Wallpaper, Settings and the lock. **The layout lock** is a switch in Settings (Home > Lock home), and what a locked Home refuses says to unlock it there.
- **Widgets** (lor-r0f9, the picker and menu restored by lor-znz1; `home/Widgets.kt`, `WidgetEdit.kt`, the app's `WidgetHost.kt`). The overview's Widgets opens a sheet: LoR's own Timer first (a `timer` block, added to that Home page at once or taken off it), then the main profile's widget providers by app. A choice asks Android for a widget id and binds it, through Android's "allow" dialog when the bind needs it, then opens the widget's own set-up screen if it has one. The `widget` block is written, at the end of that Home page with Undo, only after all of that succeeded; a dialog or set-up screen that is cancelled, or an edit that is refused, writes nothing and gives the id back to Android (`AppWidgetHost.deleteAppWidgetId`). A long press on a widget opens Resize (a handle on its bottom edge, within the provider's limits and the page's height), Settings for a widget that can be set up again, and Remove; a locked Home offers only Settings. An id no layout names is deleted at the next start.
- **Navigation.** The pages run Agent, My Day, then the Home pages, left to right: swipe sideways through them, right from the first Home page for My Day and again for Agent. Swipe up to open the drawer and down to return to the page it opened from; in the drawer, swipe sideways through its tabs. Pull down on a Home page and let go at least 36 dp lower to open Android notifications; a tap that drifts opens nothing. A scrolling list, or a widget with something that scrolls the way of the swipe, sideways included, takes the swipe until its edge. A swipe takes the axis it leans along by 1.25 times the other, so a diagonal picks none until it leans. A slow sideways swipe commits 64 dp from where it started (a fifth of the width where that is less) and a slow vertical one at 80 dp; a fling over 350 dp/s commits once it has gone 16 dp, and one flung back stays (`FollowMotion` in `home/Motion.kt`; lor-3lm3 lowered these from 30% of the width, 110 dp, 800 and 400 dp/s after Sumeet found most swipes fell back). A swipe the system takes away (its own Back or Home gesture) commits nothing: the page goes back to where it was. A fold or an unfold keeps the page, the drawer's tab and each list's scroll. Quick send opens from the Home press while home is at rest, the assistant gesture and the Agent page's button; a double tap on empty Home no longer opens it, since it fired by accident (lor-3lm3).
- **Agent and My Day** are the two pages left of Home (lor-r36x). Each draws sections in cards on the veil.
  - **Agent**, the leftmost page, opens Quick Capture on Ask Agent. Its sections follow this order (lor-4j6q, lor-69f1).
    - **Needs you** counts pending T3 approval requests and questions across listed conversations. Each listed conversation shows one request at a time, approvals first. After a response the next request can appear. An empty live list says "No approvals or questions."
    - **Running** shows active T3 turns.
    - **Recent failures** shows failed threads last updated within 24 hours that have no open request. One failure is visible initially. Expand the section to see the rest. Open takes the owner to the thread in T3. Failures never increase the request count.
    - **Delegated in LoR** shows `agent_queue` from `/device/home` when available, excluding tasks already flagged in LoR. This section and Running initially show two rows each and expand on demand.
    - **Threads** lists up to 20 other T3 conversations, most recently updated first. It skips conversations already in Needs you, Running or Recent failures. Tapping a thread opens it in T3 on the cover or beside the list on the inner screen.
  - **My Day** leads with the timer, counted time, Quick Capture and the calendar. Next, with no timer running, is the one thing for the next free stretch, with Start, why, and another thing or a break; with a timer on a project or a task, On this project keeps its last change, next step, open work, notes, time and T3 threads close instead, its open work and threads beside the rest at 600 dp (Today's **Next** and **On this project**). Goals and habits follow, side by side at 600 dp and above. The first three goals are ordered by weekly target, then name. The first three habits expand to the full list. Two recent sessions can be restarted. Flags, six owner tasks, and people follow. The app and launcher open the dashboard for detailed edits.
    The owner arranges the sections under Today (lor-iwab), in `layout.json`'s `my_day` (`layout-v2.md`): Settings' My Day page (Settings, Launcher, or "Arrange My Day" at the foot of My Day) moves each up or down and hides it, Needs you excepted, with Undo; Default order puts them back. Goals and habits pinned from the app's Goals ("Pin to My Day" on an open one) come first in their cards, marked Pinned, ahead of the first three of the rest, so a goal outside the top three stays in reach. A pin LoR no longer lists draws nothing, and the app's Goals says how many there are, with Unpin. On the inner screen Next (or On this project) runs the width, the sections between it pair off into two columns in turn, and a section alone runs the width. The app's Today draws the same arrangement.
  - **Progress.** The `focus` object on `/device/home` carries counted seconds, goal hours over seven days, habits and recent counted sessions. A habit's evidence stays separate from today's and the week's manual log counts. Did it sends the habit ID to `POST /device/habit`, which uses the dashboard's existing commitment writer. Log again records a new occurrence; `date` logs a missed earlier day, and `remove` takes back that day's latest log. Each goal carries `history` (its four weeks, sources, last progress, next action, six sessions, five done tasks) and each habit `history` (frequency, horizon, progress, 28 days with logged counts and sensed words, four weeks), from `src/server/history.ts`. `suggestion` is Today's Next and `context` its On this project, from `src/server/nextAction.ts`; each is null when it does not apply.
  - `GET /device/home?device=` is read-only: the one thing as the wall picks it, the brief's first line, Needs you, oldest first, each saying whether it is a Google task, and the day for its arc: wake window, time left, the running timer, the next five timed events not yet over, and `agent_queue`, LoR's work queue for the agent: open tasks assigned to it, those queued for the next run first, oldest first, then the rest by latest change, each with the T3 thread working it, at most 10, and `weather`, Google's current conditions at the phone's latest location fix (lor-g4ta), or null.

  **What a page says about its service** (lor-r36x). The phone holds one typed state for each service, `Unconfigured`, `AuthRequired`, `Offline` or `Ready` (`agent/ServiceState.kt` in the shared module; `LorClient.state`, `LorReads.state` and `AgentModel.lorState` and `t3State` in the app). For LoR: no usable address is `Unconfigured`; a 401, a 403 or a redirect to a sign-in page is `AuthRequired`; anything else that fails is `Offline`. For T3: never paired is `Unconfigured`, a pairing T3 refuses is `AuthRequired`, a lost connection is `Offline`. A page turns its service's state into one thing at most (`Gates`):
  - Nothing was ever read and the service isn't `Ready`: one card in the middle of the page and nothing else, no sections and no capture button. Its one 48 dp button is Open Settings (LoR's address or access), Pair with T3 (which opens Settings, the one place the phone pairs: scan T3's QR code or paste a pairing link) or Retry (offline; it reads LoR again and reconnects T3).
  - A disconnected page keeps its last read under a banner such as "Last updated 2h ago · Retry". Until T3 is live and loaded, Agent labels the list **Last known requests**, omits the count and disables Deny and Send answer. Review in T3 remains available. An unpaired or refused T3 shows the connection card instead of cached threads.
  - The first read under way: one quiet line.

  No page shows a status code, a reply's body or an exception's name; `LorClient.describe` and `Gates` hold every word, and their tests check them. Home's LoR blocks stand in a stack with no page around them, so each keeps one plain line of its own ("LoR isn't answering.").

  **Quick Capture** is one bottom sheet (`quicksend/SheetView.kt`) with three kinds on a segmented control: **Task** creates an owner task and **Note** appends to the inbox page, both through `POST /device/capture`; **Ask Agent** starts a T3 thread, in the `assistant` project unless another of T3's projects is picked from the chips under the field. It opens on Ask Agent from the Agent page's button, a press on Home at rest and the assistant gesture (which attaches a screenshot the sheet can leave out), and on Task from My Day's button. The kind can be changed with the text kept. Its controls are 48 dp, a failure shows in one muted-red container under the field with the text kept, and with T3 unpaired Ask Agent says so in one line and Send is off while Task and Note still work. It replaces the capture menu and dialog and the quick-send sheet. `/device/capture` still accepts `ask` (a task queued for the next agent run), which the phone no longer sends: asking the agent from the phone is a T3 thread. The server also offers `POST /device/notes/v1` for recoverable Note submissions: a frozen operation UUID identifies one atomic inbox append and durable SQL receipt, recoverable across lost replies, later edits and process restarts. [Protocol, common vectors and restore limits](phone-note-capture.md). The older capture path remains available to existing phones.

  **T3 request cards.** The shell summary does not establish the exact command and target. **Review in T3** opens the requesting thread in the paired environment and leaves the request pending. The link goes to the thread as a whole. Find the matching request and verify its command and target before deciding. LoR offers no way to grant a T3 approval. **Deny** declines the request. **Answer** opens a question's choices and **Send answer** submits the reply.

  A request from a side chat or subagent names its source and project. Review, denials and answers follow that source. The T3 icon opens the listed parent conversation. On the Agent page, tapping the card text opens that conversation on the cover or selects it on the inner screen. LoR flags have separate Done and Seen actions (below).

  At 600 dp wide or more, as a full panel (the Fold's inner screen), Agent is a place to work with the agent (lor-iabt): on the left, at most 420 dp wide, the same column, with the capture button at its bottom-end corner; on the right, in a card of its own, the chosen thread. A tap on a card's or a row's text chooses its thread; with none chosen, the first T3 card's thread shows, else the most recently updated. The choice is kept in memory, so a fold and an unfold come back to it. The right column shows the thread's title, project and state with Open in T3; its last six user and assistant messages, oldest at top, as plain text (Markdown marks show as written) with who wrote each and when; the same request card under **Waits on you** or **Last known request**, or a failure card under **Recent failure**; and a reply box that sends to the thread with `message.dispatch` (`deliveryIntent: auto`), in the app's process scope, so leaving the panel doesn't cancel it. A failed send keeps the text and says why under the box. The thread is read with `orchestration.getThreadProjection` when it is shown and again when its row's `updatedAt` in the shell changes, one read at a time; there is no second subscription. As a half, and on the phone, the page is the single column. At 600 dp wide or more T3 opens in a split pane, but stock Android won't put home in a split, so the other half is the last app used (whether One UI does better is still to check on the Fold).
- **LoR on home** (lor-lz97, decision lor-p86v), native Compose. A stack can hold LoR's blocks, each a section of Agent or My Day in a card: `today` (Today), `needs-you` (up to three cards), `running` (T3's running turns; 3) and `t3-queue` (the agent's work queue, `agent_queue`; 5), and any number of `goal` and `habit` blocks (lor-iwab), one goal or habit each by id, with Start or Did it, added from the widget picker after the Timer and removed from their long press; one LoR no longer lists says so with Remove. The `needs-you` block combines T3 request cards, recent failures and LoR flags in that order, with the same actions as on the pages. Its count includes all those cards, even the ones beyond the three shown. Past its rows a block says "N more", which opens Agent on the left surface. A layout file's `t3` panel draws Agent and its `lor` panel My Day, as the two pages do. A tap on an agent task's text opens its T3 thread, or the dashboard when no run has it. A block or panel showing T3 holds the T3 connection while on screen, as the Agent page does.
- **What the panels change** (lor-rz50, decision lor-dofd), as the web's Today and Tasks do, through `POST /device/task` and `POST /device/timer` (below):
  - **Done.** A tick on each task in My Day's Tasks card marks it done, or not done again (`done`, `reopen`); Undo sends the other. Done on a LoR flag card (My Day's Needs you and the `needs-you` block share one card) also clears the flag, so its Undo reopens the task without it. A Google task has neither and says "Google Tasks". The wide Tasks card draws the tasks done today struck through under the open ones, as Due soon does.
  - **Seen** on a flag card clears the flag (`seen`), with no Undo.
  - **To the agent.** A long press on an owner's open task in the Tasks card offers Give to the agent (`queue`), with Undo; a task with the agent is tagged so. A long press on a task in the agent's queue offers Take back (`unqueue`), whose Undo is offered only while no run has claimed the task. `/device/tasks` carries no assignee, so a task counts as the owner's when `agent_queue`, read whole (under 10), hasn't it.
  - **The timer**, under Today (the `today` block and My Day): Pause or Resume and Stop with one running; Start with none, whose menu offers Untitled and `/device/state`'s recent intents, read each time it opens. No Undo, as on the web.

  A write shows at once and runs in the app's process (`lor/LorWrites.kt`), holding the task as it will be over the reader's last replies until a read begun after the write has it, then reads `/device/home` (and the lists, while My Day is on screen) again. Home's one Undo bar says what was done. Each row takes one write at a time, its controls disabled meanwhile; a write that fails puts the row back and says why under it, in the server's words when it refused.
- **`GET /device/search?q=`** (lor-uh4l): the launcher's find or act, as `/search` finds it without the record. Read-only.
- **LoR's other reads for the phone**, beside `/device/home`, both read-only (`GET` only) and kept off `/device/home` so they are read only where they are shown: `GET /device/tasks`, the open tasks as the web's Today lists them in Due soon (by due date, then title, undated last, from the same function, `openTasks` in `src/server/graph.ts`), at most 100 with `open` counting all, each with its due date, overdue, who it waits on, its project, flagged, assigned to the agent (`agent`), and a legacy Google Tasks flag (always false), and `done_today`, the tasks marked done today in the same shape (`doneTodayTasks`, which the web's Due soon also draws struck through); and `GET /device/people`, the People list's Overdue (most overdue first) and Birthdays within 30 days (soonest first), at most 30 each, with last contact, cadence, days overdue, days to the birthday and the age turned, never an address or number.
- **LoR's writes for the phone's panels** go through the web's rules: `POST /device/task` beside `POST /device/timer`, each calling the same `intents.ts` or block functions as the web's own actions, with `via: "ui"` and the phone's name as `source_ref` where the function records one (decision lor-dofd). `POST /device/task` takes `{id, action, device?}`: `done` (`completeTask`, which also clears a flag), `reopen` (`reopenTask`), `seen` (`unflagTask`), `queue` (`queueTask`, behind the tasks already queued) and `unqueue` (`assignTask` to the owner, dropping the queue and the thread). It replies with the task after the write, `{id, title, status, done, assignee, queued_at, flagged}`, and refuses as the web does, in the `/device/*` error shape: `409 google-task` for done or reopen on a Google task, `400 bad-input` for a bad body or a task that can't take the action (queueing a done task), `404 not-found` for an unknown id.
- **T3.** The app pairs with T3 Code like T3's mobile app does (a pairing link or token, `t3/Pairing.kt`) and keeps the session in its own storage. Over the WebSocket (`t3/T3Connection.kt`) it subscribes to the shell for threads and pending requests, sends denials and question answers using the original thread and request IDs, and launches threads. Review opens the T3 app by deep link. The launcher reports when the app is missing.
- **T3 Live Updates** (`live/LiveUpdates.kt`) follow turns in progress, including turns waiting for a decision. A failed turn ends its notification. An approval notification offers **Deny** and, when a thread link is available, **Review in T3**. Both actions require authentication. Deny checks that the same request is still pending. The notification cannot grant approval.

**Auth.** Settings accepts a Cloudflare Access client ID and secret for the configured HTTPS LoR address. Device requests send both headers there and disable redirects. The separate LAN backup address uses its own token for HMAC only. With no Service Token configured, the existing Tailscale Serve address still works. `/device/*` is not under `/api/`, so it is routed there.

**Building and installing.** `cd android && ./gradlew assembleDebug`, then `adb install -r app/build/outputs/apk/debug/app-debug.apk` over wireless debugging: the phone is paired with this box and reachable over Tailscale at `100.83.51.27` (the port changes each time wireless debugging is switched on; `nmap -p 30000-50000` finds it). `testDebugUnitTest` runs the session-building tests on the JVM. The T3 emulator image (`start-t3-emulator`, run under `sg kvm`) works for trying it against the test database at `http://10.0.2.2:3857`.

**Activity blocks** (`src/server/attribution/activity.ts`, pure; `fill.ts`, the sync). The actual lane fills itself, in order of precedence: the owner's own blocks (timer, manual, anything committed), then calendar events, then phone app use, then stays at known places. `syncFill` runs the three fills in that order; each sees what outranks it as taken, keeps a block's id while its span is unchanged, and changes a label only where it came from a rule. It runs after every phone upload (over the time the upload covers), after every calendar poll, and inside every block write.

- **Phone blocks** (`origin = auto_activity`). Each app session takes the label of the first rule matching its package (`attribution_rule.match_app`). Same-label sessions under 10 minutes apart join; a session under 2 minutes that starts within 2 minutes of a block's end belongs to it (a reply in the middle of work), so a blink on home after the phone sat locked doesn't stretch the block; a block with under 3 minutes on screen is a glance and is dropped. The title is the breakdown ("T3 Code 14m · Reddit 1m"), and the block links to its sessions.
- **Place blocks** (`origin = place`). Places are entities of kind `place` with `lat`, `lon`, `radius_m` (default 150 m). A stay is a run of fixes at one place no more than 75 minutes apart, padded 10 minutes at each end but never past a fix somewhere else; fixes vaguer than 250 m are ignored. A stay becomes blocks only where nothing else claims the time, so an afternoon at the office minus the Reddit is "probably working". A rule on the place (`match_place`) labels it. `lor places` also lists unnamed places the phone keeps visiting, with rough hours, so the agent can ask what they are.
- **Unlabelled is grey.** A phone or place block with no rule has no intent: it shows on Today, counts for nothing, and can be labelled by hand, with "remember" making a rule for the app or the place.
- **Glances** are not blocks but are counted: Today and `lor day` show screen time, pickups (a session after 2 minutes of nothing), and glances (pickups over within 2 minutes). They measure distraction, not time.
- **Not yet:** waking hours from sleep, a desktop sensor.
---

## Security

Privacy of the owner's own data is not a constraint: collecting everything is the point (product rule 6). The phone and this box are treated as one trust zone of about equal security. What matters is LoR's credentials, who can reach the box, and third-party text steering an agent that can act.

| Risk | Position |
| --- | --- |
| **A crafted email steers the agent into acting.** | **Accepted by the owner.** Every run reads full third-party text and holds read-write Google access through `gog`. The mitigations are soft: the skill says such text is data, the one rule says to ask before anything irreversible, and bulk mail never reaches a model. Nothing prevents it. Do not add a permission layer. |
| The agent does something unwanted | The one rule. Accepted. What it writes in LoR is versioned or undoable and badged. |
| The agent, or text from an email, rewrites what every run loads | Only the owner sets `in_digest`. The content is not locked: unattended runs are told not to edit those pages, Notebook shows who last changed each, and the morning brief reports changes. |
| LoR's credentials in git or logs | Credential files are 0600, outside the repo, under `~/.config/life-on-rails/`; tokens LoR obtains at runtime get a file of their own, which LoR writes. `scrubLog` on structured logs. Never stored in tables. Codes and links inside the owner's own messages and mail are his data, not LoR's credentials, and are stored like the rest. |
| Reachable by others | Binds loopback by default. `/api/v1` also checks the source address. Off-box access is by Tailscale identity or a verified Cloudflare Access token, each on its own listener; the two home-network listeners serve one device each, keyed. |
| LoR writing to Google or reading mail | Not possible with its scopes. |

LoR's egress is Google's APIs and `api.whatsapp.com`.

## Tests and backup

- `pnpm test`: pure functions (weekly hours, intervals, fill, parsers, zod). No database, no network.
- `pnpm test:db`: runs against `life_on_rails_test` over the socket (`LOR_TEST_DATABASE_URL`), migrations applied once, tables truncated between tests. (Not a rolled-back transaction per test: the code under test opens its own transactions, and the two-rapid-taps case needs two connections that commit.) Skips loudly when the variable is unset. The invariants live in Postgres (the `--base` check, the one-open-block index, the delete rules, generated search columns), so write paths are tested here.
- Google code is tested against API responses in `tests/google/fixtures/`. They are hand-written in the API's shape until LoR's login exists to record real ones.
- `scripts/ui-check.mjs` drives the screens in headless Chrome against a server on the test database (`scripts/ui-server.sh`).
- **Backup:** the existing nightly timer runs `scripts/backup-postgres.sh`. Ordinary installations keep seven successful `pg_dump -Fc` files. An installation with dated ownership, including after reversal, requires matching settings and saves SQL, private Git and saved file recovery state as a verified set. [Verification, isolated restore and concurrency limits](dated-writer.md#private-backup-and-isolated-restore) cover both forms. Dated activation and release installation remain separate operations.
- **Page recovery rehearsal:** `pnpm pages:archive` exports and restores complete page history through a private local Git archive. [Commands, consumer inventory and verification](page-archive.md) cover the two-database synthetic rehearsal. The live page writer stays in PostgreSQL.
- **Logs:** JSON lines to journald. Titles and subjects may be logged; secrets never.

## Where things are

```
src/shared/            envelope, ids, local time, line diff
src/db/                schema, client, migrate, seed (and the seed pages)
src/server/            env, logging, status, boot
src/server/jobs/       scheduler, the job list
src/server/google/     LoR's login, Calendar/Contacts/Gmail calls, the syncs
src/server/attribution/ fill, the block state machine, rules, interval math
src/server/hours.ts     committed weekly hours (pure, and the read)
src/server/memory/     pages, entities, search, the digest, changes
src/server/mail/       check, bulk rules, the wake queue
runner/                scheduled T3 threads and headless Codex for mail
src/server/api/v1.ts   one endpoint per lor verb
src/server/functions/  what the screens call
src/routes/            Today, Graph, Memory, Capture, /health, /api/v1
cli/lor.mjs            the agent's CLI
skill/SKILL.md         the lor skill
scripts/               serve.mjs, google-auth, seed-graph, host setup, systemd units, UI check
```

---

## State of the build

Built on 2026-10-14, in this order, each checked as described.

| | Built | Checked by |
| --- | --- | --- |
| 1 | Postgres 18, migrations, the production server, the scheduler, backups | The service survives `kill -9`, exits non-zero with no database, and a nightly dump restores. Not yet checked: an actual reboot. |
| 2 | Memory API, `lor`, the skill, the `assistant` T3 project | Two fresh T3 threads: one stored and updated a person with a thread citation; the other found the page by search, had a stale write refused, and ran a task end to end. |
| 3 | Calendar sync (the Google Tasks sync built with it was removed in the reset) | Tests against hand-written API responses. **Not yet run against Google:** needs the owner's OAuth client. |
| 4 | The owner-only listener behind `tailscale serve` on port 3847 | A request through Serve from this box got the identity header and the page; without the header it is refused; `/api/` is not routed there. Not yet checked from the phone. |
| 5 | World model, Graph (the scores built with it were replaced by weekly hours in the reset) | Tests, and a browser pass that added a goal, a habit, and a task and checked the numbers. |
| 6 | Today | Tests for every state-machine row and fill rule, and a browser pass: timer, fill, relabel, remember a title. Not yet: a week of real use. |
| 7 | Mail notifications | Tests with a fake mailbox. **Not yet run against Google.** |
| 8 | Memory screen | A browser pass: read, undo the agent's edit, a conflicting save, history, revert, people, timeline, search. |
| 9 | Overnight close (removed in the reset; `wake_snoozed` keeps its one lasting duty) | Tests; it ran once on the boot after it was added. |
| 10 | People: contacts import, last in touch, keep-in-touch cadences, birthdays | Tests with a fake Contacts account (import, merge, edits, deletions, expired token) and for every channel of "last in touch"; a browser pass over the People screen. **Not yet run against Google.** |
| 14 | Messages: texts keep their words (whole SMS store on first run); WhatsApp's encrypted backup uploaded by the phone, decrypted and imported by `whatsapp_import`; message text searchable; `recent_messages` on entities; group chats left out of last in touch | Pure tests for crypt15 (format checked against wa-crypt-tools' source: varint header size, IV in field 3, HKDF key) and for reading msgstore (groups, @lid, system notices); database tests for search, recent messages and a repeat import; a 300 MB upload streamed to disk; on the emulator against the test server, a sync uploaded a text with its words and a backup that the job imported. Installed on the phone; the first real backup (14 Oct) imported 164,982 messages from 248 chats. |
| 15 | One model for who an exchange was with: generated `observation.kind`, `parties` and `author`, indexed; last in touch, recent mail and recent messages read them. WhatsApp groups as `group` entities with members (`entity_member`); `lor people --groups`; the timeline groups messages by conversation | Database tests for groups (members, @lid, pending invites, rename), the timeline and mail parties; the people tests unchanged and passing. |
| 13 | Activity blocks: phone app use and stays at known places fill the actual lane by precedence; glances counted | Pure tests for grouping, stays, unknown places, and phone stats; a database test of precedence, rules, the agent's label surviving a re-sync, and "remember"; a browser pass; run over two real days (11 phone blocks). |
| 12 | Needs you: flagged tasks on Today, in the digest, and as phone notifications (since replaced by the channel); unattended runs no longer touch T3 | Tests for flag, notify-once, done, and seen; a browser pass over the Today card; on the emulator against the test server, a sync showed the notification. |
| 11 | The phone app: app usage, calls, texts, Health Connect, location, the timer tile, settings | JVM tests for session building; on the emulator, a sync uploaded app sessions and calls to the test database and the tile started and stopped a timer. Installed on the phone over wireless adb; permissions are granted on the phone. |

| 16 | The persistent agent: the WhatsApp channel, `lor message`, history, flags over the channel, the brief on Today and the wall, the Ask box, nightly as a T3 thread with time inference and flag follow-up, the work queue; the phone's notifications and the evening confirm removed | Tests for receive, hand-off failure, recipient changes, what other runs sent, flags, history and the dashboard; a systemd unit ran `t3 thread start --wait`. |
| 17 | The wall display redrawn: Today as the day arc inked by goal with one thing inside it (`lor wall pin` over the automatic choice), Goals as a ledger with each goal's next task, Tasks by when due; goal short titles; Next Screen from the firmware 1.8.18 menu | Pure tests for the choice of the one thing, screens, and each page; DB tests for the pin and short titles; frames rendered from live data and looked at |
| 18 | Money through Plaid (removed in the reset; its tables are kept) | DB tests with a fake bank, and Plaid's Sandbox on the test server. Never linked to a real account. |
| 19 | The reset's pruning: no Google Tasks sync, no proposals or confirm step, no decay scores, no Plaid; timers and labels commit directly; weekly hours computed when read | Tests for every state-machine row, auto-apply rules and the hours functions; a browser pass over Today, Tasks and Goals on the test server. |

**Waiting on the owner**

1. **A reboot,** whenever convenient, to see everything come back without a login.

**Not built**

- **Waking hours from sleep data** (the waking day is still `LOR_WAKE_START`/`LOR_WAKE_END`).

### When wanted

Not scheduled. Each is written when its absence is felt.

- **Wiki maintenance:** rename and merge (rewriting inbound links), backlinks, lint, entity merge. These are what a server-side index of links and citations is for; add `page_link` and `page_citation` then.
- **Library:** books, articles, and papers as `document` rows with text stored per part, cited down to the page with quotes checked against the source. Until then the agent reads a PDF with `pdftotext` and cites it as `url:` or a thread.
- **A mail triage tier:** a tool-less model reading each batch before an agent with real access does, if mail runs prove costly.
- **Planning tools:** weekly hour adequacy, applying `seeds/*.json` from the UI, a settings screen, a graph canvas, a life-in-weeks strip.
- **Desktop activity:** a Linux agent if a desktop session ever exists, and a Windows agent on `legend`, both on the phone's ingest path. Idle detection comes with them.
- **A digest size budget, retention, embeddings:** when a digest is too long, the disk notices, or search demonstrably misses things.

## Not doing

Scores of any kind: goals show committed hours. Money and bank feeds. Multi-user, billing, or hosting for anyone else. A mail client. A contacts editor (contacts are edited in Google). Google Tasks sync. Writing to Google from LoR. Calendar push. Calendar autopilot. iOS. Keystroke, clipboard, or microphone capture for now. Local-first sync, CRDTs, Flutter. Any agent framework in LoR.

## Open questions

1. **OAuth consent screen.** `gmail.metadata` is a restricted scope. Whether an unverified app can be "In production" with it for one user, so the refresh token does not expire after seven days.
2. **Drive files as sources.** Not yet.

## Alternatives set aside

- **Extend the 2023 Next app.** Two routers, two ORMs, wrong scoring, built as a SaaS. Rewrite was cheaper.
- **ActivityWatch plus Notion.** No world model and no planned-versus-actual; the join is the product.
- **LoR reading Google through `gog`.** It asked one tool to be both the agent's full-access hands and LoR's read-only reader.
- **The agent inside LoR.** LoR would have to build a tool loop, chat, scheduling, notifications, and a phone client that T3 already has. Reversible later: an in-app agent would call the same `/api/v1`.
- **A fork of T3 Code** with LoR's screens or the phone sensor built in. Constant merge conflicts against a fast-moving UI; the phone has a small app of its own instead.
- **Expo for the phone app.** Every sensor needed native code anyway (usage events, the call log, the tile, background work), so the app is plain Kotlin.
- **An approval queue or permission tiers for the agent.** Judged worse than the occasional unwanted action.
- **A Hono worker plus a Vite SPA.** Would isolate the clock from dev reloads; not worth a second process while `pnpm dev` is simply not the clock.
