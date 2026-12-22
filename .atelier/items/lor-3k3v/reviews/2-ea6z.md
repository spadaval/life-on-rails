---
schema: atelier.review
schema_version: 3
round: 2
commit: 1d2ba9dd86f9ace0522b0cb83c9cdb04794d319c
reviewers:
- thread:delegated-task:command%3Amcp%3Ad0e25243-590f-4c13-b6a7-5e77e52e6125%3Adelegate-task%3A87e56bf7-16a9-4f74-b644-dc3741dde6d5
model: null
verdict: approve
created_at: 2026-12-22T14:52:43.812Z
---

## Summary

Reviewed round 2 of `lor-3k3v` at `1d2ba9dd86f9ace0522b0cb83c9cdb04794d319c`, checking the delta since round 1 (`025da067..1d2ba9dd`), the full change (`main...1d2ba9dd`), the Ready-for-review criteria in [item.md](../item.md), the mission contract in [mission.md](../../../missions/lor-6dc7/mission.md) and [decisions.md](../../../missions/lor-6dc7/decisions.md), and the round 1 observation in [1-iklq.md](1-iklq.md).

### Changes since round 1 (`025da067..1d2ba9dd`)

- **Silently skipped writes:** [submission.ts](../../../../src/server/channel/submission.ts) now reads back the exact `sync_cursor` hold token before committing the reservation transaction, and verifies both `UPDATE ... RETURNING token` and `prior(tx, s)` inside the acceptance transaction before committing. A silently skipped or altered hold throws and rolls back without dispatching; a silently skipped or inconsistent receipt/observation throws and rolls back the entire acceptance transaction, leaving the hold intact and zero observations. Covered by PostgreSQL `BEFORE INSERT` / `BEFORE UPDATE ... RETURN NULL` trigger tests in [assistantSubmission.test.ts](../../../../tests/db/assistantSubmission.test.ts).
- **Surviving observation without receipt:** `prior(tx, s)` in [submission.ts](../../../../src/server/channel/submission.ts) now checks `observation` by `stableId("assistant-submission-v1", s.id)` when no `sync_cursor` row exists, returning `uncertain` without writing a hold or dispatching. This prevents a duplicate handoff or false acceptance claim after a partial restore or receipt deletion, and prevents dispatch against an unrelated preexisting observation at that ID. Covered by [assistantSubmission.test.ts](../../../../tests/db/assistantSubmission.test.ts).
- **PostgreSQL JSON text bounds:** [assistantSubmission.ts](../../../../src/shared/assistantSubmission.ts) now rejects embedded NUL (`\u0000`) and unpaired UTF-16 surrogates (`\uD800`–`\uDFFF`) via Unicode-mode regex `/[\u0000\uD800-\uDFFF]/u`, preserving valid astral surrogate pairs while rejecting unsavable JSON text before reservation. Covered by `embedded NUL` in [assistant-submission-v1.json](../../../../android/fixtures/assistant-submission-v1.json) and HTTP 400 checks for NUL plus lone high/low surrogates in [assistantSubmissionHttp.test.ts](../../../../tests/db/assistantSubmissionHttp.test.ts).
- **Round 1 finding `1-iklq.1` and UUIDv8 parity:** [assistant-submission-v1.json](../../../../android/fixtures/assistant-submission-v1.json) adds uppercase and short-segment UUID rejections to both `invalid_requests` and `invalid_results`, adds an accepted result vector with the server's deterministic UUIDv8 `observation_id` format, and trims trailing spaces from result vector names. [assistant-submissions.md](../../../../docs/assistant-submissions.md) documents lowercase canonical UUIDs, UUIDv8 observation IDs, NUL/unpaired surrogate rejection, hold read-back, and surviving-observation handling.

### Full item and contract check (`main...1d2ba9dd`)

- Versioned `submission-submit` and `submission-check` schemas ([assistantSubmission.ts](../../../../src/shared/assistantSubmission.ts)), `submitAskAgentFn` ([today.ts](../../../../src/server/functions/today.ts)), `handleAssistantRequest` ([assistantHttp.ts](../../../../src/server/assistantHttp.ts), wired from [$.ts](../../../../src/routes/device/$.ts)), shared channel helpers ([channel.ts](../../../../src/server/channel/channel.ts)), durable SQL hold/receipt logic ([submission.ts](../../../../src/server/channel/submission.ts)), shared web/Kotlin vectors ([assistant-submission-v1.json](../../../../android/fixtures/assistant-submission-v1.json)), and documentation ([assistant-submissions.md](../../../../docs/assistant-submissions.md), linked from [v2-product-engineering-spec.md](../../../../docs/v2-product-engineering-spec.md)) all satisfy the Ready-for-review checklist and mission decisions.
- Legacy `askAgentFn`, `askFromDashboard`, `replyInbox`, `GET /device/assistant`, and `POST /device/assistant` `send`/`read`/work paths remain intact; older parsers refuse the nested versioned shape; no schema, migrations, grants, services, or client UI changes were added.

### Checks run

- Verified the isolated PostgreSQL 18 runner's SHA-256 (`b6b179b1bdef9bdfe24e1b4a77fe2f64db7df22fe4fbb03eb448b5d3e7d5de80`) and inspected the script to confirm network-isolated bubblewrap execution against disposable databases built from the Git index.
- Executed the isolated runner once in `complete` mode from this checkout:
  - TypeScript typecheck (`tsc --noEmit`): passed (`Types ok`).
  - Affected database suites (`vitest.db.config.ts`): 125 passed (125), 0 skipped.
  - Pure test suite (`vitest.config.ts`): 531 passed (531).
  - All three isolated PostgreSQL 18 databases retained 22 Drizzle migrations.
- Checked `git diff --check main...1d2ba9dd` (clean), checked the diff for private paths (none), and ran `atelier check` (clean).

### What was not checked

- Compiled server execution, live/disposable format 3 backup restores, Kotlin test compilation against [assistant-submission-v1.json](../../../../android/fixtures/assistant-submission-v1.json), and downstream client/restore trials (`lor-181w`, `lor-c62r`, `lor-08go`).

No findings. Ready to approve.
