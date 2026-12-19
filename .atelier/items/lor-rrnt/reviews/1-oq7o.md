---
schema: atelier.review
schema_version: 3
round: 1
commit: c828cd09e472741c9665ce67a25970bfc645b2e0
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A7b1d373c-0437-488e-b25d-58f7f7f4aeb8
model: null
verdict: approve
created_at: 2026-12-19T21:09:48.053Z
---

## Summary

- **Complexity:** low — 7-line monotonic read-sequence guard (`latestRead` ref) in `useAssistantData`, plus a focused Playwright regression flow and `verify-lor` feature doc.
- **Value:** high — stops stale `/device/assistant` reads from reopening an already answered question across the Assistant queue, navigation badge, and Status screen, sparing the owner a duplicate decision that the server would reject.
- **Risk of merging it:** low — client-only read-ordering guard that leaves writes, delivery, question identity, polling cadence, and other apps untouched, and is trivial to revert.

The value clearly justifies the minimal change.

Reviewed the full diff `main...c828cd09e472741c9665ce67a25970bfc645b2e0` (`src/components/assistantClient.ts`, `scripts/ui-assistant-ordering.mjs`, `scripts/ui-check.mjs`, `.claude/skills/verify-lor/SKILL.md`, `.claude/skills/verify-lor/references/features/assistant.md`) and every caller of `useAssistantData`, `fetchAssistant`, and `announceAssistantChanged` across `src/` (`src/routes/__root.tsx`, `src/routes/assistant.tsx`, `src/routes/status.tsx`, `src/routes/index.tsx`, `src/routes/search.tsx`).

Verified against every Goal, Scope, and Ready-for-review line:
- `useAssistantData` assigns each `refresh()` call a sequence number (`++latestRead.current`) and ignores both resolved snapshots and caught errors unless `mounted.current && read === latestRead.current`; effect cleanup increments `latestRead.current` so reads started before an effect restart cannot publish afterward.
- All mounted web consumers of `/device/assistant` (Assistant page, root navigation badge, and Status) share `useAssistantData`, while `postAssistant`, `act`, `announceAssistantChanged`, 60-second polling, and server versioned-conflict handling stay intact.
- `scripts/ui-assistant-ordering.mjs` reliably exercises late pre-answer focus snapshots over a real `Answer & queue` POST (verifying 1 POST, 1 stored answer in CLI `work list`, answered row staying `ready`, other question staying `needs_you`, and nav badge staying accurate), superseded 503 errors after good refreshes, older successes not clearing a newer 503 alert, `Retry` recovery, 60-second polling superseding a focus read, and `/status` + nav badge keeping newer counts.

Checks run (isolated against `life_on_rails_test` on `/tmp/os-routing.6wpTxXxx/pg-socket`, `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, Vite on `127.0.0.1:3979`):
- `pnpm test` — 47 test files, 425 tests passed.
- `pnpm typecheck` — passed.
- `pnpm test:db tests/db/work.test.ts` — 8/8 passed (versioned conflicts, worker ownership, unanswered questions).
- `pnpm test:db tests/db/device.test.ts tests/db/assistantWorkspace.test.ts` — 31/31 passed.
- `node --test tests/verify-lor-assets.test.mjs` — passed.
- `atelier check` and `git diff --check main...c828cd09e472741c9665ce67a25970bfc645b2e0` — passed.
- `node scripts/ui-check.mjs assistant-ordering /tmp/lor-review-rrnt` on Vite `:3979` — passed (visually inspected screenshots; 6 expected HTTP 503 console messages from intentional failure fixtures, 0 asset errors).
- `node scripts/ui-check.mjs assistant /tmp/lor-review-rrnt` on Vite `:3979` — passed (0 browser or asset errors).
- Production build checks were intentionally skipped per lead scope (handled on boat).

No findings.
