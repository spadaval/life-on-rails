---
schema: atelier.review
schema_version: 3
round: 1
commit: 988598196f9fc0610a08e1fa7879b05e55cd49e6
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A38d16bb9-cd41-48d4-9a3e-b475ed25c469
model: null
verdict: approve
created_at: 2026-12-19T21:21:42.395Z
---

## Summary

Reviewed the full diff `main...988598196f9fc0610a08e1fa7879b05e55cd49e6` against `.atelier/items/lor-lab5/item.md` and the referenced prior review findings `.atelier/items/lor-r2pv/reviews/1-ntqd.md` (`1-ntqd.1` and `1-ntqd.3`). Inspected `src/server/memory/client.ts`, `src/server/memory/search.ts`, `src/server/api/v1.ts`, `src/server/find.ts`, `scripts/topic-clients.ts`, `docs/topic-writer.md`, and `tests/topic-writer/clients.test.ts`, and checked all callers of `registerPageWriter`, `pageWriter`, `withPageRead`, and `search`.

Verified every requirement against the implementation:
- `src/server/memory/search.ts` checks `input.q.trim()` and returns `[]` before entering `withPageRead` or querying SQL, then gates on `withPageRead` if and only if `kinds` (defaulting to `SEARCH_KINDS` when `input.in` is omitted or empty) includes `"page"`. Non-page searches (`entity`, `intent`, `obs`, or combinations excluding `"page"`) run directly against SQL when Git is disconnected, while default, empty-filter, page-only, and mixed searches still refuse with `topic-writer-unavailable`.
- `src/server/memory/client.ts` stores at most one `Registration` per pool in `WeakMap<Tx, Registration>`, refuses a second registration on the same pool with `Refused("writer-already-selected", ...)` without disturbing the existing entry, leaves distinct pools isolated, keeps the unregistered path unchanged, and guards detachment by entry identity so double-detaching an old registration cannot remove a replacement.
- `docs/topic-writer.md` accurately documents the one-writer-per-pool rule, separate topic/dated rehearsals, double-detach safety, and search freshness boundary. No serving configuration, live settings, UI, or schema changed.

Independently ran the verification suites serially against the assigned pre-migrated synthetic databases (`gate_source_test` and `gate_rebuild_test` on `/tmp/os-routing.6wpTxXxx/pg-socket`, with `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, `LOR_TEST_SKIP_BOOT=1`, no migrations or builds):
- `pnpm test:topic-writer`: 27/27 passed (`tests/topic-writer/writer.test.ts` and `tests/topic-writer/clients.test.ts`).
- `pnpm test:topic-memory`: 21/21 passed (`tests/db/memory.test.ts`).
- `pnpm test`: 425/425 passed (47 test files).
- `pnpm typecheck`, `git diff --check main...988598196f9fc0610a08e1fa7879b05e55cd49e6`, and `atelier check`: all passed.

### Size

- **Complexity:** low — simplifies `client.ts` to a single entry per pool in the existing `WeakMap` and moves the blank-query/page-kind check ahead of `withPageRead` in `search.ts`, with no new moving parts.
- **Value:** medium — closes both deferred reader-boundary findings from `lor-r2pv` (`1-ntqd.1` and `1-ntqd.3`), keeping non-page searches usable during a page-store outage and preventing hidden uncommitted projections across nested writer transactions.
- **Risk of merging it:** low — normal startup registers no writer, page-including searches still enforce freshness verification, and duplicate pool registrations fail loudly with `writer-already-selected`.

The change is proportional to the goal and every Done when line holds. No findings.
