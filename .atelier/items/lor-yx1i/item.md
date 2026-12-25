---
schema: atelier.item
schema_version: 3
id: lor-yx1i
title: "Follow-up cards: a table, /api/v1/cards and lor card, for the T3 sidebar"
status: in_review
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3Aed83ed23-e941-4226-a7d1-1a0a2744d5f5%3Adelegate-task%3A6c361ba2-b429-4841-8ca2-099bad5bf836
ready: null
trivial: null
caused_by: null
created_at: 2026-12-25T08:32:12.830Z
---

## Goal

Sumeet can settle a finished T3 thread without losing the question or warning in its last message. LoR stores that leftover as a follow-up card, T3's sidebar shows it and delivers the reply, and agents write one with `lor card add`.

The routes and JSON follow a contract shared with the T3 frontend, which another agent is building at the same time, so field names and status codes are fixed.

## Ready for review

- [x] The migration `0023_silent_luke_cage.sql` creates `follow_up_card` and changes nothing else. `assistant_work`, the queue worker, the brief, `src/server/access.ts` and the Android code are untouched.
- [x] A create repeated with the same `origin_key`, later or at the same moment, leaves one card and returns it with `created: false`.
- [x] A repeated `reply_id` changes nothing, a new one replaces an undelivered reply, and a wrong one on `delivered` is a 409 that leaves the card open. A late repeat of `delivered` does not settle a card Sumeet has reopened.
- [x] Settle, reopen, snooze and wake can each be repeated, and a settled card refuses a snooze.
- [x] `GET /cards` returns open cards, snoozed ones included. `state=all` adds up to 200 settled ones, and `replied=1` keeps only cards with a reply.
- [x] T3's sidebar has its own token, in `~/.config/life-on-rails/cards-token` (mode 0600, made once at boot). It opens `/api/v1/cards` and what is under it, and no spelling of a path reaches another route with it.
- [x] Every `/api/v1` response is JSON with a `Content-Length`, errors included, which T3's HTTP/1.0 preview tunnel needs.
- [x] `lor card add|list|show|settle|reopen` work, and `add` run twice with the same arguments makes one card.
- [x] The `lor` skill, `lor help`, the spec, `AGENTS.md` and the verify skill's API reference describe cards and the token.

## Scope

- `src/server/cards.ts`, `src/server/cardsToken.ts`, the routes, authorization and `Content-Length` in `src/server/api/v1.ts`, `cli/lor.mjs`, the schema and migration, tests and docs.
- `scripts/ui-server.sh` gives the test server a token file in `/tmp`, because it loads the real env file and would otherwise write the real token.
- Out: the T3 frontend, and deploying.

## Report

Cards work end to end against the test server, through both `curl --http1.0` and the CLI. `vitest run`: 511 passed. `scripts/test-db-fast.sh`: 376 passed, 10 of them new in `tests/db/cards.test.ts`. `tsc --noEmit` is clean. The raw HTTP replies are in `/var/tmp/lor-cards-yx1i/out/curl.txt` on buildbot.

Choices a reviewer may question:

- `lor card add` in a linked Git worktree sends the main checkout as `root`, not the worktree. Most T3 threads run in worktrees, and a worktree's path matches no T3 project.
- `lor card list --replied` also asks for `state=all`. A delivered reply settles its card, so the open list alone would hide nearly every answer.
- `project` and `thread` may each name a T3 environment, but the table has one column. Two different values are refused with a 400 instead of dropping one.
- `lor` exits 3 on an empty card list, as it does for its other empty results.
- The cards token is read once, at boot. A damaged file is logged and left alone, and then only `LOR_AGENT_TOKEN` opens the cards.

To deploy: `pnpm db:migrate`, then `pnpm build` and restart `lor-web`, which makes the token file.
