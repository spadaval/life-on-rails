---
schema: atelier.item
schema_version: 3
id: lor-scul
title: Remove LoR's follow-up card stack
status: open
mission: lor-a2s1
labels: []
priority: medium
blocked_by:
- lor-ies9
- lor-7gr5
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-26T07:05:47.334Z
---

## Goal

LoR no longer has follow-up cards. They live in Atelier Server (lor-ies9), so the table, the code, the token and the documentation that describe them here are gone. The skill already sends agents to `atelier card` (lor-pvb8).

## Ready for review

The lead completes this list when lor-7gr5 is done. What the mission's Outcome needs from it:

- [ ] A migration drops `follow_up_card`, and its declaration leaves `src/db/schema.ts`. The migration is run on the test database only.
- [ ] `src/server/cards.ts`, `src/server/cardsToken.ts`, `LOR_CARDS_TOKEN_FILE`, `loadCardsToken`, the card routes and the cards token's branch of `authorized` in `src/server/api/v1.ts`, `lor card` in `cli/lor.mjs`, `LOR_CARDS_READ_ONLY` (lor-8spr), `scripts/export-cards.sh` (lor-nc5h) and their tests are removed.
- [ ] Two tests that sit among the card tests and are not about cards are kept: the check that every `/api/v1` response carries an exact `Content-Length` (`tests/db/cards.test.ts`), moved to a route that stays, and "leaves work capture's --link a single address" (`tests/lor-cli.test.ts`). `lor work capture --link <url>` still sends the whole address.
- [ ] `AGENTS.md`, `docs/v2-product-engineering-spec.md` (the settled choice that cards live in LoR, the table list, the CLI and API sections), `lor help`, `scripts/ui-server.sh` and the verify skill's references no longer describe cards in LoR. `skill/SKILL.md` already teaches `atelier card`: lor-pvb8 changed it at the cutover, and this item leaves that section as it is.
- [ ] lor-z20l's record plans its cards through `atelier card`, and stays open and unstarted.
- [ ] `pnpm typecheck`, `pnpm test` and `pnpm test:db:fast` pass.

## Scope

- The files named above and one migration.
- Out: the live database, the live env file, the live `cards-token` file and deploying, which are the lead's after the merge (mission.md, "Deploying a drop"); project cards on Goals (`getProjectCards`, `src/server/projectCards.ts`, `lor intent set`), which are a different thing with the same word; the standing assistant; the six retired tables (lor-zo1h).
