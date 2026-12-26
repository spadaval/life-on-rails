---
schema: atelier.item
schema_version: 3
id: lor-8spr
title: A setting makes LoR refuse card writes and name atelier card
status: building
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

- [ ] With `LOR_CARDS_READ_ONLY=1`, `POST /api/v1/cards` and `POST /api/v1/cards/<id>/state`, `/snooze`, `/reply` and `/delivered` each answer 409 with code `cards-moved` and a message that names `atelier card` as the replacement, with either token, and `follow_up_card` is unchanged afterwards.
- [ ] With it on, `GET /api/v1/cards` (with `state=all` and `replied=1` too) and `GET /api/v1/cards/<id>` answer as they do with it off.
- [ ] The refusal comes after the token check and before the body is validated or the card looked up: no token is still 401, and a write naming an id that does not exist is 409 with the setting on and 404 with it off.
- [ ] A `POST /cards` whose `origin_key` already exists is refused like any other write.
- [ ] `lor card add`, `settle` and `reopen` print the server's message and exit 6 when the setting is on; `lor card list` and `show` work. The CLI holds no copy of the setting.
- [ ] Unset or `0` is off, and then `tests/db/cards.test.ts` and the `lor card` tests in `tests/lor-cli.test.ts` pass with no change to their existing cases. Any value other than `0` or `1` stops LoR at boot.
- [ ] The setting is described where the env file's settings are described (`src/server/env.ts` and the spec's env listing), and the verify skill's API reference lists the `cards-moved` refusal.
- [ ] `pnpm typecheck`, `pnpm test` and `pnpm test:db:fast` pass.

## Scope

- `src/server/env.ts`, the card routes in `src/server/api/v1.ts` or `src/server/cards.ts`, their tests, the spec's env listing and `.claude/skills/verify-lor/references/features/api.md`.
- Out: `scripts/` (lor-nc5h is adding the export there), `skill/SKILL.md` and `lor help`, which keep describing cards until lor-scul removes them, the live env file, and deploying.
