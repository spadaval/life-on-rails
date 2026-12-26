---
schema: atelier.review
schema_version: 3
round: 1
commit: 1b8a8ef4463bcf8e4aa0478026794bf39ba3ee74
reviewers:
- thread:delegated-task:command%3Amcp%3A21e41fb7-024a-4846-a3b2-4368209baf1e%3Adelegate-task%3Ab483eaf8-8bf4-4ff3-87c5-a9981ad276af
model: null
verdict: approve
created_at: 2026-12-26T07:28:14.065Z
---

## Size

- **Complexity:** low. One env flag in `src/server/env.ts`, one pre-dispatch guard in `src/server/api/v1.ts`, documentation updates, and focused unit and database tests, with no new moving part.
- **Value:** high. The cutover outcome requires stopping LoR card writes with a config toggle while keeping card reads working.
- **Risk of merging it:** low. Ships off by default (`0` or unset), leaves existing card routes and tests unchanged when off, and is cheap to toggle or revert.

## Summary

Reviewed `main...1b8a8ef4463bcf8e4aa0478026794bf39ba3ee74` against the item's Ready for review criteria and `.atelier/missions/lor-a2s1/decisions.md` (decisions 2 and 3), and checked every reference to `follow_up_card`, card handlers, and `cli/lor.mjs` to confirm no other write path bypasses `handleApi` and the CLI holds no copy of the setting.

Verified locally in a detached worktree:

- `pnpm build` and `pnpm typecheck` pass.
- `pnpm test` passes (53 files, 516 tests), including the new `tests/env.test.ts` and unchanged `tests/lor-cli.test.ts`.
- `scripts/test-db-fast.sh 2` passes 380 of 381 tests, including the new `tests/db/cardsReadOnly.test.ts` and unchanged `tests/db/cards.test.ts`. The single failure is the pre-existing `tests/db/voice.test.ts` note ranking test tracked on `main` as `lor-1rwj`, which the Ready for review criteria explicitly exclude.
- Running the built server (`node scripts/serve.mjs` with `LOR_ENV_FILE=/dev/null` and an isolated `DATABASE_URL`) with `LOR_CARDS_READ_ONLY=yes` and `LOR_CARDS_READ_ONLY=` exits 1 with a Zod error naming `LOR_CARDS_READ_ONLY`.

No findings. Approved.
