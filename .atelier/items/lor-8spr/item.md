---
schema: atelier.item
schema_version: 3
id: lor-8spr
title: A setting makes LoR refuse card writes and name atelier card
status: in_review
mission: lor-a2s1
labels: []
priority: high
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aba40c67e-f65f-4afb-bff2-67dfe0986eb6%3Adelegate-task%3A33a45fa2-ec7c-4431-86bd-a904146164e8
ready: null
trivial: null
caused_by: null
created_at: 2026-12-26T07:05:42.437Z
---

## Goal

At the cutover, the lead running it can stop LoR from taking card writes, so a client that still points at LoR cannot leave a card in the old store after the cards have moved. One setting in the env file, `LOR_CARDS_READ_ONLY`, does it, as decisions 2 and 3 of `.atelier/missions/lor-a2s1/decisions.md` fix. It ships off, and LoR behaves exactly as before until someone turns it on.

## Ready for review

- [x] With `LOR_CARDS_READ_ONLY=1`, `POST /api/v1/cards` and `POST /api/v1/cards/<id>/state`, `/snooze`, `/reply` and `/delivered` each answer 409 with code `cards-moved` and a message that names `atelier card` as the replacement, with either token, and `follow_up_card` is unchanged afterwards.
- [x] With it on, `GET /api/v1/cards` (with `state=all` and `replied=1` too) and `GET /api/v1/cards/<id>` answer as they do with it off.
- [x] The refusal comes after the token check and before the body is validated or the card looked up: no token is still 401, and a write naming an id that does not exist is 409 with the setting on and 404 with it off.
- [x] A `POST /cards` whose `origin_key` already exists is refused like any other write.
- [x] `lor card add`, `settle` and `reopen` print the server's message and exit 6 when the setting is on; `lor card list` and `show` work. The CLI holds no copy of the setting.
- [x] Unset or `0` is off, and then `tests/db/cards.test.ts` and the `lor card` tests in `tests/lor-cli.test.ts` pass with no change to their existing cases. Any value other than `0` or `1` stops LoR at boot.
- [x] The setting is described where the env file's settings are described (`src/server/env.ts` and the spec's env listing), and the verify skill's API reference lists the `cards-moved` refusal.
- [x] `pnpm typecheck`, `pnpm test` and `pnpm test:db:fast` pass, apart from the voice search test in `tests/db/voice.test.ts` that fails on `main` too and is filed as lor-1rwj.

## Scope

- `src/server/env.ts`, the card routes in `src/server/api/v1.ts` or `src/server/cards.ts`, their tests, the spec's env listing and `.claude/skills/verify-lor/references/features/api.md`.
- Out: `scripts/` (lor-nc5h is adding the export there), `skill/SKILL.md` and `lor help`, which keep describing cards until lor-scul removes them, the live env file, and deploying.

## Report

The mission's lead reworded the last line under Ready for review to leave out one test: `pnpm test:db:fast` fails on it, it already fails on `main`, and it has nothing to do with cards. `tests/db/voice.test.ts`, "finds notes in any folder by remembered words", failed 5 of 5 runs alone on this change and 5 of 5 on `main` at `57b86b4e` without it. LoRA's search puts `Wiki/agent.md` above the note the question is about, since `0ef713f8` made that page longer and gave it more of the question's common words. That may be a real weakness of the ranking (a long note gains from common words), so neither the test nor the search was changed here. lor-1rwj, filed on `main` meanwhile, covers it.

`LOR_CARDS_READ_ONLY=1` makes LoR refuse every card write. One check in `handleApi` (`src/server/api/v1.ts`) does it, after the token check and before the body is read, so an unparseable body is 409 too. It covers any POST at or under `/cards`, so an address there that is no route also answers 409 instead of 404 while it is on.

An empty `LOR_CARDS_READ_ONLY=` stops LoR at boot, as "any value other than `0` or `1`" says. To turn it off, write `0` or remove the line.

Beyond the Scope's list, `.env.example` describes the setting, since that is the file an env file is copied from. The API reference also says that the test server reads the owner's env file, so after the cutover it refuses card writes unless started with `LOR_CARDS_READ_ONLY=0 scripts/ui-server.sh`.

Checks:

- `pnpm typecheck` passes, after `pnpm build` made the ignored route tree that a new worktree lacks.
- `pnpm test`, as written, failed in each of two runs on one case of `tests/runner.test.ts`, a different one each time, by passing the 5 second limit on a host with a load near 8. With `--testTimeout=30000` all 516 pass.
- `scripts/test-db-fast.sh 2`: 380 of 381 pass; the one failure is the voice test above.
- `tests/db/cardsReadOnly.test.ts` is new: the refusals with both tokens, the reads, the order of the checks, and the real `lor` against the real handler. `tests/env.test.ts` is new: the setting's values. `tests/db/cards.test.ts` and `tests/lor-cli.test.ts` are unchanged and pass.
- The built server, run through `scripts/serve.mjs`, exits 1 and names the setting for `yes` and for an empty value.
