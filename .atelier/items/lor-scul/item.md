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

LoR no longer has follow-up cards. They live in Atelier Server (lor-ies9), so the table, the code, the token and the documentation that describe them here are gone, and an agent reading LoR's skill is sent to `atelier card`.

## Ready for review

The lead completes this list when lor-7gr5 is done. What the mission's Outcome needs from it:

- [ ] Before the drop, `follow_up_card` holds the rows the dump of lor-7gr5 holds: the same count and hash. If it does not, stop and say so.
- [ ] A migration drops `follow_up_card`, and its declaration leaves `src/db/schema.ts`.
- [ ] `src/server/cards.ts`, `src/server/cardsToken.ts`, `LOR_CARDS_TOKEN_FILE`, `loadCardsToken`, the card routes and the cards token's branch of `authorized` in `src/server/api/v1.ts`, `lor card` in `cli/lor.mjs`, `LOR_CARDS_READ_ONLY` (lor-8spr), `scripts/export-cards.sh` (lor-nc5h) and their tests are removed.
- [ ] `skill/SKILL.md` tells an agent to leave a card with `atelier card`, and `AGENTS.md`, `docs/v2-product-engineering-spec.md` (the settled choice that cards live in LoR, the table list, the CLI and API sections), `scripts/ui-server.sh` and the verify skill's references no longer describe cards in LoR.
- [ ] lor-z20l's record plans its cards through `atelier card`, and stays open and unstarted.
- [ ] On deploy, the live env file loses its `LOR_CARDS_READ_ONLY` line and the live `cards-token` file is deleted.
- [ ] `pnpm typecheck`, `pnpm test` and `pnpm test:db:fast` pass.

## Scope

- The files named above, one migration, and the deploy.
- Out: project cards on Goals (`getProjectCards`, `src/server/projectCards.ts`, `lor intent set`), which are a different thing with the same word; the standing assistant; the six retired tables (lor-zo1h).
