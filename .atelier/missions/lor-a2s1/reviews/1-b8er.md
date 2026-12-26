---
schema: atelier.review
schema_version: 3
round: 1
commit: e32d633545901fbd851a4567001efe1d2131f210
reviewers:
- thread:delegated-task:command%3Amcp%3A398897c5-b9db-4332-a9f5-bc4d80055ae9%3Adelegate-task%3Ae410a256-eca3-4e7f-8d5a-bd4268c34f3a
model: gemini-4-neon
verdict: changes
created_at: 2026-12-26T07:07:29.776Z
---

## Summary

Reviewed the plan of mission `lor-a2s1` as committed at `e32d633545901fbd851a4567001efe1d2131f210`: `.atelier/missions/lor-a2s1/mission.md`, `.atelier/missions/lor-a2s1/decisions.md`, and all seven items (`lor-nc5h`, `lor-8spr`, `lor-ies9`, `lor-7gr5`, `lor-scul`, `lor-zo1h`, `lor-5h1r`), plus `.atelier/items/lor-z20l/item.md`. I did not read any other round-1 review before recording this verdict.

Checked the plan's claims and assumptions against the repository and local Postgres 18 tooling:
- Card stack and `lor-yx1i` diff: `src/db/schema.ts`, `drizzle/0023_silent_luke_cage.sql`, `src/server/cards.ts`, `src/server/cardsToken.ts`, `src/server/api/v1.ts`, `src/server/boot.ts`, `src/server/env.ts`, `cli/lor.mjs`, `scripts/ui-server.sh`, `skill/SKILL.md`, `AGENTS.md`, `docs/v2-product-engineering-spec.md`, `.claude/skills/verify-lor/references/features/api.md`, `tests/db/cards.test.ts`, and `tests/lor-cli.test.ts`.
- Retired tables and undo path: `src/db/schema.ts`, `drizzle/0000_outgoing_leader.sql`, `src/server/attribution/blocks.ts`, `src/server/functions/today.ts`, `tests/db/undo.test.ts`, and `tests/db/foundation.test.ts`.
- Backup, test harness, and live service paths: `scripts/backup-postgres.sh`, `scripts/install-postgres.sh`, `scripts/test-db-fast.sh`, `scripts/serve.mjs`, `scripts/systemd/assistant-*.timer`, `runner/{nightly,brief,mail,work}.sh`, `src/routes/device/$.ts`, and `src/server/trmnl/device.ts`.
- Verified Postgres 18 `row_to_json` UTC timestamp and `jsonb` output directly via read-only `psql` against `postgres`, and checked `pg_roles` for the local Postgres role's `CREATEDB` privilege (`rolsuper = f`, `rolcreatedb = f`). Did not inspect rows of the live `life_on_rails` database or any files outside this repository.

- **Complexity:** medium. Seven sequenced items across two phases (pre-cutover export contract and read-only gate, then post-cutover verified backup, card removal, retired-table drop, and live verification), with clear boundaries between phases.
- **Value:** high. Enables the agreed cutover of follow-up cards to Atelier Server without data loss or split-brain writes, and cleans up six unused legacy tables.
- **Risk of merging it:** high. Phase 2 executes irreversible `DROP TABLE` migrations on `life_on_rails`, and several verification and workflow steps in the plan would either pollute or mutate live data, drop tables before independent review, fail on Postgres permissions, or miss an enum dependency on single-table restore.

The overall split into two phases and the JSON Lines and read-only contracts are well-scoped and worth doing. Five important plan gaps need fixing before leading the mission.

## Finding 1: Important: Pre-cutover live check writes an undeletable open card into the live database

Recommendation: fix now

In `.atelier/missions/lor-a2s1/mission.md` ("Success criteria", third bullet under "Before the cutover"), the plan requires:

> The live service runs the merged code with the setting off, and a card can still be added, read, settled and reopened through `lor card`.

There is no `DELETE /api/v1/cards/:id` route in `src/server/api/v1.ts` and no `lor card delete` command in `cli/lor.mjs`. Running `lor card add`, `settle`, and `reopen` against the live service inserts a smoke-test row into `follow_up_card` and leaves it in `state = 'open'`, where it appears in T3's live sidebar and will be exported into Atelier Server at cutover. Deleting that row manually with SQL would contradict the mission's Authority section ("It does not turn the setting on in the live service, alter any table, or start items 3 to 7"). Meanwhile, decision 3 in `decisions.md` already designed a non-writing probe ("A write to an id that does not exist then answers 404 with the setting off and 409 with it on, which shows the setting's position without writing").

Fix: Change that pre-cutover live check to verify the deployed service without writing a card (for example, `lor card list` plus a write to a non-existent card UUID returning 404 / exit 5), and run the full `lor card add`, `show`, `settle`, and `reopen` round-trip against the throwaway test server (`scripts/ui-server.sh` on port 3857) or `pnpm test:db:fast`.

## Finding 2: Important: `lor-scul` and `lor-zo1h` put irreversible live drops and deploys inside `Ready for review`, before review and merge

Recommendation: fix now

Both `.atelier/items/lor-scul/item.md` and `.atelier/items/lor-zo1h/item.md` include "and the deploy" in `## Scope` and place live-database drop checks and live-service cleanup inside `## Ready for review`:
- `lor-scul`: pre-drop row recount of `follow_up_card` against `lor-7gr5`, plus "On deploy, the live env file loses its `LOR_CARDS_READ_ONLY` line and the live `cards-token` file is deleted."
- `lor-zo1h`: pre-drop row recount of the six tables against `lor-7gr5`.

Under Atelier (`AGENTS.md`, "Work Tracking"), an implementer ticks every `Ready for review` line before `atelier submit`, which happens before independent review and before `atelier merge`. `AGENTS.md` ("Checking the screens") also forbids running `pnpm build` in the main checkout on unfinished work. By contrast, `lor-8spr` and `lor-yx1i` both put deploying and touching the live env file out of item scope, leaving deployment to the mission lead after merge. Leaving deploy and live drops inside `Ready for review` forces the implementer either to drop live tables and deploy unreviewed branch code before review, or to submit with unchecked boxes.

Fix: Keep `lor-scul` and `lor-zo1h` scoped to code, migration, tests, and docs (verified on throwaway databases via `pnpm test:db:fast` and the test server on port 3857), matching `lor-8spr`. Move the pre-drop row recounts, `pnpm db:migrate`, `pnpm build && systemctl --user restart lor-web`, and the live env and `cards-token` cleanup into the lead's post-merge deploy sequence in `mission.md` (with the safe order for `lor-scul`: build, migrate, remove `LOR_CARDS_READ_ONLY`, restart `lor-web`, then delete `cards-token` so an earlier restart cannot recreate the token file or reopen writes on old code).

## Finding 3: Important: `lor-5h1r` requires a live undo mutation inside a read-only scope and blocks up to 24 hours on daily assistant timers

Recommendation: fix now

`.atelier/items/lor-5h1r/item.md` and the final criterion of `.atelier/missions/lor-a2s1/mission.md` have two operational problems:
1. Both require checking on the live service that "undoing a time-block change restores the block", while `lor-5h1r`'s `## Scope` restricts the item to "Reading the live service and its journals, and this item's report." Verifying undo on the live service requires mutating a real `time_block` in `life_on_rails` and hoping undo restores it, which risks live user data if `lor-zo1h` broke undo and contradicts the read-only scope and `AGENTS.md`'s rule to drive UI flows against port 3857.
2. Both require "One run each of `assistant-nightly`, `assistant-brief`, `assistant-mail` and `assistant-work` after the last deploy ended without error, by its journal." `scripts/systemd/assistant-nightly.timer` fires once daily at 02:00 local time and `scripts/systemd/assistant-brief.timer` fires once daily at 08:00 local time. An agent starting `lor-5h1r` after `lor-zo1h` deploys cannot satisfy this for up to 24 hours, and must not trigger `assistant-brief` or `assistant-nightly` manually (doing so starts real T3 threads and sends a duplicate morning brief via `lor message`). In addition, `runner/mail.sh` and `runner/work.sh` exit 0 immediately when their queues are empty, so a clean journal line alone only shows `lor mail pending` or `lor work reserve` succeeded.

Fix: Move the interactive Today/Review and time-block undo check onto the throwaway test server (`scripts/ui-server.sh` on port 3857) in `lor-zo1h` alongside `tests/db/undo.test.ts`, and keep `lor-5h1r` strictly read-only on the live service (loading Review, Today, `/device/*` reads, `lor status`, and rendering a wall display frame). For the assistant runs in `lor-5h1r`, either verify their read APIs directly after deploy (`lor context --md`, `lor mail pending`, `lor work list`, `lor reconstruct pending`, `lor day`) or explicitly document in `mission.md` and `lor-5h1r` that `lor-5h1r` waits until after the next scheduled 02:00 and 08:00 runs and must not trigger those units manually.

## Finding 4: Important: `lor-7gr5` assumes creating and dropping a scratch database on the system Postgres cluster, where the local role lacks `CREATEDB`

Recommendation: fix now

`.atelier/items/lor-7gr5/item.md` requires restoring the full `pg_dump` into a scratch database and then dropping that database. In `scripts/install-postgres.sh`, the local Postgres role is created via `sudo -u postgres createuser "$USER"` without `-d` or `-s`, and `pg_roles` confirms `rolsuper = f` and `rolcreatedb = f`. An unattended agent running `createdb` or `dropdb` against `/var/run/postgresql` will fail with permission denied and cannot proceed without `sudo -u postgres`.

This repository already avoids that permission requirement in `scripts/test-db-fast.sh` by initializing a throwaway Postgres 18 cluster in `/var/tmp` with `initdb --auth-local=trust` and `pg_ctl`, where the local OS user is the throwaway cluster's superuser and matches the table owner in the dump.

Fix: Specify in `lor-7gr5` (and `decisions.md` section 4) that the restore check uses a throwaway Postgres cluster (`initdb` and `pg_ctl`, as in `scripts/test-db-fast.sh`) that is stopped and removed afterward, rather than `createdb`/`dropdb` on the system Postgres instance.

## Finding 5: Important: `lor-zo1h` leaves Postgres enum types `proposal_kind` and `proposal_status` undecided, which can break single-table restore of `proposal`

Recommendation: fix now

`src/db/schema.ts` lines 45-46 declare two Postgres enum types used only by `proposal`: `proposalKind` (`proposal_kind`) and `proposalStatus` (`proposal_status`). `proposal` is the only one of the six retired tables that holds rows (120 rows per `decisions.md` section 4).

`lor-zo1h` does not say whether `proposalKind` and `proposalStatus` are removed from `src/db/schema.ts` or kept. If `lor-zo1h` removes them, `pnpm db:generate` will emit `DROP TYPE` for both enums. Meanwhile, `lor-7gr5` tests its single-table restore command (`pg_restore -t ...`) against the scratch database where those types still exist (or may only test `follow_up_card`, which has no custom enums). After `lor-zo1h` drops those enum types from `life_on_rails`, `pg_restore -t proposal` into the live database fails because `pg_restore -t` does not restore `TYPE` definitions.

Fix: Decide explicitly in `decisions.md` section 4 and `lor-zo1h` whether `proposal_kind` and `proposal_status` are dropped or kept. If they are dropped, require `lor-7gr5` to test its single-table restore command on `proposal` after dropping both the `proposal` table and both enum types in the scratch database, and record the exact restore steps (including restoring the types). If they are kept, record that in `lor-zo1h` and `src/db/schema.ts`.

## Finding 6: Useful: `lor-7gr5` should record the exact row-hash command so `lor-scul` and `lor-zo1h` can reproduce it

Recommendation: defer

`lor-7gr5` requires recording each table's row count and "hash of its rows in key order", and `lor-scul` and `lor-zo1h` must verify the same count and hash before each drop. `lor-7gr5` does not require the report to record the exact SQL or shell command used to compute the hash. Different queries (for example, `row_to_json` with UTC versus `COPY` or `md5(string_agg(...))`, or how an empty table hashes) produce different digests. Adding "and the exact command used to compute them" to `lor-7gr5`'s report criteria makes the pre-drop check directly repeatable.

## Finding 7: Useful: `lor-scul` should keep the non-card `/api/v1` `Content-Length` test and `lor work capture --link` guard when removing card tests

Recommendation: defer

`lor-scul` says to remove `lor card` and the card tests (`tests/db/cards.test.ts` and the `lor card` block in `tests/lor-cli.test.ts`). Two non-card checks currently live inside those card test blocks:
1. `tests/db/cards.test.ts` lines 173-183 (`dbDescribe("every /api/v1 response", ...)`) is the only test verifying that `/api/v1` responses carry an exact byte `Content-Length` header.
2. `tests/lor-cli.test.ts` line 222 (`it("leaves work capture's --link a single address", ...)`) sits inside `describe("lor card", ...)`. `lor-yx1i` added `"link"` to `REPEATABLE_FLAGS` in `cli/lor.mjs` line 86 and changed `work capture` at line 473 to `flags.link?.at(-1)`. If `lor-scul` removes `"link"` from `REPEATABLE_FLAGS` without reverting line 473 to `flags.link`, `lor work capture --link <url>` silently sends only the last character of the URL, and deleting `describe("lor card", ...)` would delete the regression test that catches it.

Note both in `lor-scul` so the implementer relocates the `Content-Length` test to another `/api/v1` test file and keeps `work capture --link` working and tested.
