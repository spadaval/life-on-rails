---
schema: atelier.review
schema_version: 3
round: 1
commit: 684ae73a880220160e1bf8b590a81aafb8e5f038
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A3ac4f404-feea-4da9-b70a-8bfbb6ccebe8
model: null
verdict: changes
created_at: 2026-12-19T17:33:44.514Z
---

## Summary

Reviewed the mission plan at `684ae73a880220160e1bf8b590a81aafb8e5f038` (`.atelier/missions/lor-9z1n/mission.md`, `.atelier/missions/lor-9z1n/decisions.md`, and `.atelier/items/lor-ll5s/item.md`) against the repository at that commit: all runner scripts (`runner/brief.sh`, `runner/nightly.sh`, `runner/work.sh`, `runner/mail.sh`, `runner/run-agent.sh`, `runner/model.sh`), systemd units (`scripts/systemd/assistant-*.service`, `lor-web.service`), server config and channel/work/mail code (`src/server/env.ts`, `src/server/channel/channel.ts`, `src/server/work.ts`, `src/server/mail/wake.ts`, `src/shared/channel.ts`, `src/db/pages/agent.md`), existing tests (`tests/runner.test.ts`, `tests/channel/channel.test.ts`, `tests/db/channel.test.ts`, `tests/db/work.test.ts`, `tests/db/mail.test.ts`, `tests/db/setup.ts`), and docs (`docs/v2-product-engineering-spec.md`, `.env.example`, `README.md`, `AGENTS.md`). I did not run live commands or tests since this is a plan review, and I did not read the other round-1 review (`.atelier/missions/lor-9z1n/reviews/1-lc7c.md`) before writing this review and recording my verdict.

- **Complexity:** medium — touches four shell runners, `src/server/env.ts` and `t3StartThread`, offline rehearsal tests across scripts and Postgres, and operating docs, with no new service or schema migration.
- **Value:** high — directly satisfies the owner's ask to switch and restore the assistant workspace via one setting without splitting launch paths or coupling ordinary workspace sessions to the assistant role.
- **Risk of merging it:** low — the default workspace stays `~/google/assistant`, inbox routing stays on `LOR_CHANNEL_THREAD`, and no live service or unit is switched.

The planned direction and scope are proportionate to the Outcome (no `Shrink:` or `Reject:` needed). However, three contract and verification details should be pinned down before implementation starts so the server helper, runner scripts, and offline rehearsal do not diverge or make unprovable claims.

## Finding 1: Important: Pin down the shared `LOR_ASSISTANT_DIR` contract and `t3StartThread` boundaries

Recommendation: fix now

`decisions.md` says to read `LOR_ASSISTANT_DIR` as data ("respecting the process override, configured env file and existing default in that order. Reject an unusable override before reserving work. The server launch helper needs the same boundaries even though no current call site uses it."), and `lor-ll5s` requires that "Tests drive the four scripts and the server's new-thread helper with the default, a configured workspace including spaces and a restored default. An invalid destination fails without launching elsewhere, consuming a ticket or acknowledging mail. Unrelated secrets stay out of child environments."

Checked against `src/server/env.ts` and `src/server/channel/channel.ts`, four concrete gaps will cause divergence or secret leakage in normal use:

1. **Empty-value restoration diverges between server and shell.** `src/server/env.ts:63` defines `LOR_ASSISTANT_DIR: z.string().default(path.join(homedir(), "google/assistant"))`. In Zod, `.default()` only fires on `undefined`, not `""`. Because `.env.example` documents optional settings as `KEY=` and `lor-web.service` loads `~/.config/life-on-rails/env` via systemd `EnvironmentFile` (exporting `LOR_ASSISTANT_DIR=""`), restoring the default by setting `LOR_ASSISTANT_DIR=` leaves `env.LOR_ASSISTANT_DIR === ""` on the server while shell `${LOR_ASSISTANT_DIR:-...}` falls back to `~/google/assistant`. Conversely, `process.env.LOR_ASSISTANT_DIR=""` blocks `process.loadEnvFile` from reading the env file, whereas bash `[[ -z "${LOR_ASSISTANT_DIR:-}" ]]` falls through to the file.
2. **Invalid-path rules are undefined.** The plan does not state how both shell and server handle relative paths, `~/` expansion (`scripts/lab/publish.sh` expands `~`, `env.ts` does not), whitespace-only values, non-existent paths, non-directories, symlinks, or a missing/unreadable `LOR_ENV_FILE` (note existing tests use `LOR_ENV_FILE=/dev/null`).
3. **Server validation must be call-time, not import-time.** `src/server/env.ts` parses `env` once at module import. Validating directory existence in `env.ts` would crash `lor-web` startup (breaking the existing inbox and tests where `~/google/assistant` does not exist) instead of failing in `t3StartThread`.
4. **`t3StartThread` currently inherits every server secret and injects no role prompt.** `src/server/channel/channel.ts:54-65` calls `execFile(env.LOR_T3_BIN, ...)` with no `env` option, so it passes `LOR_AGENT_TOKEN`, `LOR_CHANNEL_KEY`, `LOR_LAN_BACKUP_TOKEN`, `LOR_TRMNL_KEY`, `GOOGLE_MAPS_KEY`, and `DATABASE_URL` (loaded into `process.env` by `lor-web.service` / `env.ts`) to the child process. It also passes `prompt` verbatim with no assistant role / `agent`-page instructions, even though `lor-ll5s` Goal states "make each new launch select its role without relying on ambient instructions in the destination."

Fix: State the exact shared contract in `decisions.md` and `lor-ll5s`: how empty string in process env vs env file resolves to the default, what constitutes a valid path (e.g., absolute existing directory, explicit decision on `~` and symlinks, missing/empty env file falls back to default while an unreadable configured file fails), that server directory validation happens at `t3StartThread` call time rather than in `env.ts`, and that `t3StartThread` passes a stripped/allowlisted child `env` (no unrelated `LOR_*` / `GOOGLE_*` / `DATABASE_URL` secrets) and applies the same explicit role/agent-page launch framing.

## Finding 2: Important: Clarify which inbox and queue paths deduplicate on replay and require `t3Handoff` in the offline rehearsal

Recommendation: fix now

`mission.md` Success criteria #2 requires exercising "a busy inbox thread, a refused reservation, mail and a restart with outbound delivery disabled. Check stable routing, acknowledgements and no replay of completed work after restoration. Distinguish a fully recorded delivery from a crash before acknowledgement." `lor-ll5s` Ready for review #3 similarly requires counting "accepted launches and acknowledgements, including a completed request presented again."

In `src/server/channel/channel.ts`, the two inbound paths have different replay properties:

- `receive()` (`channel.ts:116-136`) derives a deterministic `stableId("channel", m.id)` and skips already-recorded observations, so re-presenting a completed `m.id` after restart produces 0 handoffs, while crashing between `handoff` and `recordObservation` produces 2 acceptances and 1 observation (`lor-wny6`).
- `askFromDashboard()` / `replyInbox()` (`channel.ts:147-180`, `341-378`) — the active in-app inbox path when outbound WhatsApp delivery is disabled (`LOR_CHANNEL_KEY=""`) — has no idempotency key and generates a fresh `uuidv7()` on every call. Re-presenting a completed `replyInbox` call will always hand off a second turn and insert a second observation.

Additionally, `tests/db/channel.test.ts` currently injects an in-process fake `handoff` callback and never invokes `t3Handoff` with a recording `LOR_T3_BIN` stub, and `tests/db/setup.ts` truncates all tables between `it()` blocks.

Fix: Name explicitly in `decisions.md` and `lor-ll5s` which paths are idempotent on replay after restoration (`receive` by external `m.id`, completed `assistant_work` tickets, and acknowledged `wake_queue` mail) versus `replyInbox`/`askFromDashboard` (which routes to `LOR_CHANNEL_THREAD` without transport changes, per Scope, and has no request-level dedup key). Require the rehearsal to drive real `t3Handoff` against a recording `LOR_T3_BIN` stub across workspace switch, restart (without truncating DB state between phases), and rollback so stable `LOR_CHANNEL_THREAD` routing is actually proven.

## Finding 3: Important: Validate `LOR_ASSISTANT_DIR` upfront in `runner/mail.sh` and separate script vs DB refusal checks for `runner/work.sh`

Recommendation: fix now

Two runner-script details in the plan do not line up with the current scripts:

1. **`runner/mail.sh` masks an invalid workspace when no mail is due.** `runner/mail.sh` checks `lor mail pending` and exits 0 when `.due != true`, only calling `runner/run-agent.sh` (where `cd` currently lives) when mail is due. If workspace resolution/validation only runs inside `run-agent.sh`, an invalid `LOR_ASSISTANT_DIR` silently succeeds every two minutes until a mail burst goes quiet, hiding misconfiguration during switch/rollback checks.
2. **Runner-script refusal vs worker `lor work begin` refusal are distinct layers.** `mission.md` Success criteria #1 asks the runner script tests (with recording substitutes) to verify "one launch per accepted job, no launch on refusal", while `lor-ll5s` Ready for review #2 requires "A queued worker still begins with its versioned reservation check. No work starts if refused." In `runner/work.sh`, `lor work begin $id --version $version` is executed *inside* the launched T3 session, not by `work.sh` itself — a recording `t3` substitute never runs it. Script-level tests can prove "no launch" on invalid `LOR_ASSISTANT_DIR` or empty/refused `lor work reserve` (and verify the prompt puts `lor work begin $id --version $version` first and stops on refusal, and leaves the destination directory free of injected `AGENTS.md`/role files), while DB/API tests prove `beginWork` refuses stale/duplicate/deleted reservations.

Fix: Require `runner/mail.sh` to resolve and validate `LOR_ASSISTANT_DIR` before `lor mail pending` (while keeping validation in `runner/run-agent.sh` for direct calls), and separate the `work.sh` refusal expectations cleanly between runner-script assertions (invalid dir / empty or refused `reserve` => 0 launches, prompt orders `lor work begin` first, destination dir unmodified) and DB assertions (`beginWork` refusal => no worker bound).

## Finding 4: Useful: Reconcile the unmerged `lor-wny6` reference between `decisions.md` and `mission.md`

Recommendation: defer

`decisions.md:25` says "Track this separately in lor-wny6 and retain lor-doyc for a mail run that acted before it died." At `684ae73a8802` (and on `main` at `cc6b5108`), `.atelier/items/lor-doyc/item.md` exists, but `.atelier/items/lor-wny6/item.md` does not — it exists only on the unmerged branch `backlog/inbox-acceptance` (`17ae59a5`). Meanwhile `mission.md` Scope cites `(lor-doyc)` but omits `lor-wny6`. If `lor-9z1n` lands before `backlog/inbox-acceptance`, `decisions.md` will point to a missing item ID.

Fix: Either land `backlog/inbox-acceptance` first (or include `lor-wny6` on the branch) and cite `lor-wny6` consistently in `mission.md` Scope, or note in `decisions.md` that `lor-wny6` is pending on `backlog/inbox-acceptance`.

## Finding 5: Useful: Include the `lor-web` restart boundary and `.env.example` in the operating-guidance checklist

Recommendation: defer

Because the four assistant timers are oneshot units that will read `LOR_ASSISTANT_DIR` on each tick while `lor-web.service` loads `EnvironmentFile=%h/.config/life-on-rails/env` once at boot (`src/server/env.ts`), editing the env file changes the four timers on their next run immediately, whereas `lor-web` keeps its previous `LOR_ASSISTANT_DIR` until restarted (benign today only while `t3StartThread` has no call site). Also, `.env.example` currently omits `LOR_ASSISTANT_DIR` entirely, and `docs/v2-product-engineering-spec.md:474` hardcodes `~/google/assistant/` and its `AGENTS.md`.

Fix: Add `.env.example` and the timer-vs-`lor-web` reload timing (when a `lor-web` restart is needed during switch/rollback) to `lor-ll5s`'s documentation checklist so operators are not surprised when rehearsing or later adding a server caller.
