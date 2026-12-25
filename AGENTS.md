# Life on Rails v2 — agent notes

Single-user self-hosted personal OS. What LoR is, what it is not, and how it sits next to T3 Code and the agent are in `docs/v2-product-engineering-spec.md` ("Who is who", "Settled choices"), with the state of the build; read it first. A change that crosses one of those decisions changes the spec too.

## Rules

- Personal project, one box, no users: no staged rollout. Work is tracked in Atelier (`.atelier/`), worked the Agent Factory way (see "How work lands").
- Development and iteration tools run on this host (tests, typechecks, dev servers, the shared module's capped browser build); anything heavier runs off it: Android builds on the Mac first (`android/mac-build.sh`, ssh host `mac`) with boat as the fallback, other heavy builds on boat or in CI. Emulators run on the Mac (T3 Code device host `mac`), with boat as the fallback, never on this host.
- Prefer the simplest shape: no fallbacks, watchdogs, retention, or permission layers until their absence is felt.
- Add a table when the code that uses it is written.
- Never import from `archive/2023/` (frozen 2023 draft).
- `vercel.json` is a stopgap, not a deploy config: LoR is not hosted on Vercel. A Vercel project from 2023, `life-on-rails-hxia`, is still connected to the GitHub repo and failed a deploy on every push; the file turns its Git deploys off. Delete the file once that project is disconnected in Vercel (item lor-h3e9).
- `pnpm dev` is UI-only. The scheduler starts only from `scripts/serve.mjs`.
- Hours read **commitments only** (`kind = 'time_spent'`), never observations. `time_block.committed` is denormalized; truth = `commitment`.
- There are no scores, proposals or confirm step. A commitment is written directly, by three things only: `stopRunningBlock` when the timer ran 60 s or more, `recategorizeBlock`, and `applyAutoRules` (an ended block whose `rule_id` names an `auto_apply` rule). A fill block nobody committed stays an uncommitted `time_block`; its `intent_id` is a guess and counts for nothing.
- The nightly reconstruction (`reconstructDay`, `src/server/attribution/reconstruct.ts`) writes supported time as `origin = 'inferred'` blocks, committed the way `recategorizeBlock` commits (`via = 'agent'`). It writes only time its slice's own evidence supports, never over timer, manual or committed time, an inferred block the owner changed, or an exclusion (`time_exclusion`). It revises or withdraws only its own untouched blocks (bounds, label and commitment as in `time_inference`). Owner edits that remove inferred time record an exclusion. New or changed evidence queues its completed days (`reconstruct_queue`) at any age, in the write that changes it: `recordObservation` and the calendar poll.
- Weekly hours (`src/server/hours.ts`) are recomputed from `[t, t_end]` intervals with a sweep-line merge, when read; nothing is stored. `commitment.value` is display-only. A pause is never inside a block.
- The tables and columns of removed features (`proposal`, `score_snapshot`, `money_*`, `intent.google_task_id`, `intent.completion_weight`, `intent.goal_mix`, `commitment.proposal_id`) stay in Postgres and in `src/db/schema.ts` so no migration drops them. No code reads or writes them.
- No overlapping actual seconds. Calendar, phone (`auto_activity`), and place blocks are fill: `syncFill` runs calendar, then phone, then place fill, each deciding which of its blocks should exist and changing only what differs. Precedence: timer/manual, inferred and anything committed, then calendar, then phone, then place.
- Every writer of `time_block` calls `lockBlocks(tx)` first and re-syncs fill in the same transaction.
- Local-day arithmetic goes through `src/shared/localTime.ts`. Never add 24 hours to move a day.
- Queries are SQL through postgres.js; pass JSON with `sql.json(...)`, never a pre-stringified string.
- Server functions return JSON-safe values only (ISO strings, not Dates).
- Config is the env file only (`~/.config/life-on-rails/env`); every comment in it on its own line.
- Binds `127.0.0.1:3847`. Two more loopback listeners sit behind a proxy each, and each trusts only its own proxy's proof of identity (`src/server/access.ts`): `:3848` is the only thing `tailscale serve` targets and checks the owner's `Tailscale-User-Login`; `:3851` (`LOR_CF_PORT`, on when `LOR_CF_ACCESS_TEAM` and `LOR_CF_ACCESS_AUD` are set) is the only thing `cloudflared` targets and verifies Cloudflare Access's signed `Cf-Access-Jwt-Assertion`: the owner's everywhere, the phone's Service Token (`LOR_CF_ACCESS_SERVICE_ID`) on `/device/*` and `/ingest` only. Neither routes `/api/`, and both refuse `/device/whatsapp-backup` with a 403. All three serve `/lab/`, the design lab's static files from `LOR_LAB_DIR` (filled only by `scripts/lab/publish.sh`), read-only and under a Content-Security-Policy that lets a lab page connect to nothing outside `/lab/`, post no form, open no window, frame nothing and be framed by nothing, so it cannot reach LoR's data. Two listeners are on the home network, each off when its bind is unset. The TRMNL X's (`LOR_TRMNL_BIND:3849`): the firmware's `/api/setup|display|log` and its images, every call keyed; and the firmware build in `LOR_TRMNL_FIRMWARE` by its exact name, unkeyed because the updater sends no headers. The WhatsApp backup's (`LOR_LAN_BACKUP_BIND:3850`, plain HTTP, and it does not start without a `LOR_LAN_BACKUP_TOKEN` of 32 characters): `GET /device/whatsapp-backup/health?nonce=<hex>`, which answers `HMAC-SHA256(token, nonce)` so the phone knows the box before it sends anything, and `POST /device/whatsapp-backup` signed with `X-Lor-Backup-Ts` and `X-Lor-Backup-Sig = HMAC-SHA256(token, ts + ":" + Content-Length)`; the token itself never travels, and every other path is a 404. Nothing else.
- Credentials live in mode-0600 files under `~/.config/life-on-rails/`: the env file for keys set by hand, a file of their own for tokens LoR obtains at runtime (like `google-token.json`), which LoR writes when it gets them. `cards-token` is one of these: LoR makes it at boot, once, and it opens `/api/v1/cards` and no other route. T3's sidebar reads it, so `LOR_AGENT_TOKEN`, which opens all of `/api/v1`, stays out of the browser. Never in tables or logs. Titles and subjects may be logged.

## Work Tracking

Work is tracked with Atelier, in `.atelier/`: missions in
`missions/<id>/mission.md`, items in `items/<id>/item.md` with their
reviews beside them, and the rules in `config.toml`.

- Run `atelier status` first; Claude Code and Codex run it at session start
  through `.claude/settings.json` and `.codex/hooks.json`. It says what you
  hold and the next command, and `atelier <command> --help` says what each
  does. Agent Factory, loaded as `/agent-factory`, says how to decide.
- An item, in order: `atelier start <id>`, implement, tick every Done when
  line and write the `## Report`, `atelier submit`. A reviewer, in a thread
  that did not write the change, runs `atelier review <id>` and `atelier
  verdict`. Once approved, the implementer runs `atelier merge`, which
  marks the item done on `main`.
- Planning happens on `main` with `atelier new`, `set` and `ready`;
  `ready`, `drop`, `close` and `lead` make their own commit. A mission is
  read with `atelier show <mission>`.
- This repository's config names no forge, so nothing pushes for you.
  After `atelier merge`, or after planning on `main`, push it with
  `git push origin main`. The pre-push hook checks every commit the push
  brings to `main`: code arrives only through an Atelier merge. A rule
  can be passed on purpose with `ATELIER_SKIP="<reason>"` on the command;
  use it only when you mean to.
- `atelier setup` installs the Git hooks in a new clone.

## Commands

- `pnpm test` — vitest, pure functions (no database, no network)
- `pnpm test:db:fast` — write paths, in parallel on throwaway Postgres clusters; `pnpm test:db` runs them one file at a time against `life_on_rails_test` (tables truncated between tests)
- `pnpm typecheck` — tsc --noEmit
- `pnpm db:generate` — a migration from `src/db/schema.ts` (no DB needed)
- `pnpm db:migrate` — apply migrations and the seed
- `pnpm db:seed seeds/<name>.json` — load a graph seed
- `pnpm build && systemctl --user restart lor-web` — deploy
- `pnpm start` — what the unit runs: every listener and the scheduler
- `pnpm dev` — UI-only Vite dev on 127.0.0.1:3847
- `pnpm google:auth [--mail]` — LoR's own Google sign-in

## Checking the screens

Use the verify skill, `.claude/skills/verify-lor/SKILL.md`. Its CLI (`node .claude/skills/verify-lor/verify.mjs`) builds a copy of the checkout outside it, serves it on the **test** database at `:3857` (`scripts/ui-server.sh`), drives the screens through `scripts/ui-check.mjs`, and refuses the real database and lor-web's ports. Never run `pnpm build` in the main checkout to check unfinished work: it swaps the assets under the running `lor-web`, which serves blank pages until it restarts.

## The phone app

`android/` is a Kotlin + Compose app: the home screen, the phone's sensors, and the LoR app, which opens Today with Time, Goals and Settings destinations (Settings has Connections, Sensors & Permissions, Launcher and About; `am start -n com.spadaval.lor/.MainActivity --es page <id>` opens one page). The timer is a `timer` block on Home (added from the widget picker), a card on My Day and in the app, and the quick-settings tile, which opens it as a sheet. Android builds and tests run on the Mac first, through `android/mac-build.sh <checkout-root> <out-dir> [tasks]` (default tasks `assembleDebug testDebugUnitTest testReleaseUnitTest` plus `android/homecore`'s tests and the launcher lab's bundle), never on this machine. When `mac` does not answer SSH the script runs `android/boat-build.sh` on the boat VM instead, with the same arguments and the same outputs; a build that fails on the Mac is not retried on boat. `android/homecore` is the Kotlin Multiplatform module the app and the browser share. The one Gradle build allowed here is iteration on its browser target: `android/web-dev.sh` runs the launcher lab's continuous development build at `http://127.0.0.1:3860/`, in a scope capped at 4 GB of memory and 512 MB of swap, one at a time and never beside an emulator (decision lor-0v68, measured in spike lor-8a7n). homecore's common tests run on both its targets: on the Mac or boat as Android host tests, and under Node (`:homecore:wasmJsNodeTest`, allowed here in the same capped scope), where `homecore/node/skiko-under-node.mjs` hands Skia's browser-only loader its wasm. `~/.gradle/init.d/no-local-builds.gradle` refuses every other Gradle build here, Android Studio's sync included, and the production bundle for deploy is built in GitHub Actions (lor-kbog). The launcher's pages run Agent, My Day, then the Home pages: swipe right from the first Home page for My Day and again for Agent, left for more Home pages and up for the drawer, whose tabs are pages to swipe through too. Quick Capture (one sheet: Task, Note, Ask Agent) opens from a Home press at rest, the assistant gesture and the capture button on Agent and My Day, not from a double tap on empty Home. Agent is T3's page and My Day is LoR's; pairing with T3 is in Settings alone. The browser lab draws this same launcher. Any launcher or app surface in the module opens from a named fixture, in the lab by its URL hash and in the debug app with `am start -n com.spadaval.lor/.home.HomeActivity --es lab_state <name>`; `android/homecore/STATES.md` lists them. In the lab, a gesture script plays real touches and returns a recording, a frame strip and the final screen (`node scripts/lab/run.mjs <script> --version <v> --state <s> --out <dir>`, helpers in `scripts/lab/gesture.mjs`, STATES.md's "Gestures"); emulator gestures stay with T3 Code's device tools. Check a change on the emulator with the verify skill (`.claude/skills/verify-lor/SKILL.md`): it builds on boat, installs on `T3_Phone_API35` on the Mac (T3 Code device host `mac`; boat is the fallback, and no emulator runs here) pointed at the test server (`http://10.0.2.2:3857`, through the `lor-mac-tunnel` user unit), never the real one, and has the device driven through T3 Code's device tools. Sumeet's phone (wireless adb, `~/Android/Sdk/platform-tools/adb`, at `100.83.51.27` over Tailscale; find the port with `nmap -p 30000-50000`) gets a build only when he says so. The server side is `src/server/device.ts`.

## Talking to the running service

`lor` (symlinked from `cli/lor.mjs`) is the agent's CLI; `skill/SKILL.md` teaches it. Only that symlink reaches the real LoR: `node cli/lor.mjs` needs `LOR_PORT=3857` (the test server) and refuses lor-web. `lor status` shows every job. Logs: `journalctl --user -u lor-web -f`; the unattended runs: `journalctl --user -u assistant-mail -u assistant-nightly -u assistant-weekly -u assistant-brief`. A run reaches the owner with `lor message` (LoR inbox, explicit `--whatsapp` for backup), or by flagging a task (`lor task flag`, or `--flag` on create), which the inbox receives. The channel's code is `src/server/channel/`. The `agent` page (who the agent is, and what the nightly, the weekly review and the brief do) is seeded from `src/db/pages/agent.md` once and never overwritten, so a change to that file reaches the running service only when someone makes it in the live page's file, `Wiki/agent.md` in the vault: `diff <(lor page read agent --md | tail -n +2) src/db/pages/agent.md`, and fold any edit made on the live page back into the file.

## The wall display

A TRMNL X (10.3" e-paper, 1872x1404) on the fridge, pointed at LoR as its own server. Every 15 minutes it calls `/api/display`; LoR draws `src/server/trmnl/frame.ts` in the system Chrome (`playwright-core`) and serves a 2-bit grayscale PNG. Three screens: a timed wake draws Today (the day arc and the one thing, which `lor wall pin` overrides). The device runs our firmware build (`~/projects/trmnl-firmware`, branch `lor-prefetch`, version suffix `-lor<N>`, bootloader with app rollback): each response carries the other two screens, stored without being shown, so left and right on the touch bar flip through all three without reaching LoR; a middle tap fetches the screen being browsed (its `Browsing` header) fresh; holding the middle opens a menu of Diagnostics, Reset Wi-Fi, Shut Down. A new build confirms itself after its first fetch and draw; a restart before that boots the previous one. LoR offers the build named by `LOR_TRMNL_FIRMWARE` over the air to a device reporting any other version. Building, releasing over the air, flashing over USB and testing rollback are in that repo's `scripts/lor/README.md`. Check a change with `pnpm test` (`tests/trmnl`) and by rendering a frame to a file; the firmware source is `github.com/usetrmnl/trmnl-firmware`.

## Design

The look is "Elite: Mostly Harmless": `DESIGN.md` is the system, `docs/design/README.md` the short history (including the unbuilt "Astral" alternative). The impeccable design skill is vendored at `.claude/skills/impeccable/`.
