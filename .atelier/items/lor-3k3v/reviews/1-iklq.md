---
schema: atelier.review
schema_version: 3
round: 1
commit: 025da067b8e790b8a3c30188f94c93b7e7917c8c
reviewers:
- thread:delegated-task:command%3Amcp%3Ad0e25243-590f-4c13-b6a7-5e77e52e6125%3Adelegate-task%3A7b3786bb-3227-4db1-8f24-f5fc1ec25303
model: gemini-4-neon
verdict: approve
created_at: 2026-12-22T14:41:08.502Z
---

## Summary

Reviewed `main...025da067b8e790b8a3c30188f94c93b7e7917c8c` against the mission outcome and decisions in [mission.md](../../../missions/lor-6dc7/mission.md#outcome) and [decisions.md](../../../missions/lor-6dc7/decisions.md#decisions), and every Ready-for-review criterion in [item.md](../item.md).

### Sizing

- **Complexity:** medium — introduces the versioned submission contract in [assistantSubmission.ts](../../../../src/shared/assistantSubmission.ts), durable SQL hold/receipt state in [submission.ts](../../../../src/server/channel/submission.ts), an extracted HTTP handler in [assistantHttp.ts](../../../../src/server/assistantHttp.ts), the Today server function in [today.ts](../../../../src/server/functions/today.ts), shared web/Kotlin vectors in [assistant-submission-v1.json](../../../../android/fixtures/assistant-submission-v1.json), and documentation in [assistant-submissions.md](../../../../docs/assistant-submissions.md).
- **Value:** high — directly delivers the server durability and read-only check foundation required by the mission outcome so web and Android clients can verify uncertain sends without duplicate assistant handoffs.
- **Risk of merging it:** low — additive opt-in protocol stored under a distinct `sync_cursor` namespace with no schema, migration, grant, or UI changes; legacy `/device/assistant` actions and Today `askAgentFn` remain intact and covered by regression tests.

The value outweighs the moderate size and low risk. Every Ready-for-review criterion holds:

- **First submit vs check:** [assistantSubmission.ts](../../../../src/shared/assistantSubmission.ts) defines strict `version: 1` `submission-submit` and `submission-check` schemas with nested origin-specific payloads (`dashboard` with real `Today, YYYY-MM-DD` date; `app` with explicit nullable `reply_to` UUID) and explicit 16,000 UTF-16 code unit bounds after trimming. `submission-check` runs inside a `REPEATABLE READ READ ONLY` transaction in [submission.ts](../../../../src/server/channel/submission.ts), never writes, never dispatches, and verifies receipts against their matching channel observation regardless of current settings or quote visibility.
- **Concurrent, conflicting, and interrupted delivery:** First submit serializes by submission ID via `pg_advisory_xact_lock`, checks prior evidence before preflight validation (`destinationSchema`, `inboxReplyRef`), commits a `held` row before calling `handoff` with the captured destination outside the transaction, and atomically commits `recordObservation` + `accepted` receipt update on success. Independent-pool and multi-process HTTP races dispatch once; conflicting payloads (changed text, origin, date, or quote) return `conflict`; fresh IDs (including identical text) dispatch independently; SIGKILL before/after receiver acceptance, nonzero CLI exits, SQL observation/receipt write failures, preexisting observation collisions, and lost hold/receipt commit acknowledgments never authorize a second dispatch or take over a hold by age.
- **Conservation of old command, versions, and legacy callers:** [channel.ts](../../../../src/server/channel/channel.ts) shares `handoffToAssistant` (`thread send <thread> -` over stdin with `assistantEnvironment()`), `wrapInbound`, `stamp`, `sentSinceHisLast`, and `inboxReplyRef`. Older Today (`askAgentFn`) and device (`decideWork`) parsers reject the nested versioned shape before dispatch, while legacy `askAgentFn`, `replyInbox`, `GET /device/assistant`, and `POST /device/assistant` `send`/`read`/work actions keep their existing behavior and HTTP guards.
- **Quotes, privacy, and malformed evidence:** Fresh quoted sends refuse missing or non-channel quotes with `outcome: "refused", phase: "preflight", code: "quote-missing"` before creating a hold (sharing HTTP 409 with `conflict` so callers rely on the operation-bound typed body via `parseSubmissionResult`), while rechecks succeed after quotes scroll out or are deleted. `sync_cursor` holds/receipts omit message and quote text and keep the structurally validated destination private outside the client request digest. All reply shapes are strict, `Cache-Control: no-store` is set on `/device/assistant`, and SQL/CLI errors collapse to `{ version: 1, submission_id, outcome: "uncertain" }` without leaking raw text, destinations, or CLI diagnostics. Corrupt/incomplete/contradictory `sync_cursor` or `observation` evidence stays `uncertain` without dispatching or overwriting.

### Checks run

- Verified the isolated PostgreSQL 18 review runner's SHA-256 (`b6b179b1bdef9bdfe24e1b4a77fe2f64db7df22fe4fbb03eb448b5d3e7d5de80`) and inspected it to confirm network isolation, non-superuser role, and disposable databases from the checkout's Git index.
- Executed the runner in `complete` mode once from clean `025da067b8e790b8a3c30188f94c93b7e7917c8c`:
  - TypeScript typecheck (`tsc --noEmit`): passed (`Types ok`).
  - Affected database suites (`vitest.db.config.ts` across assistant, channel, device, and submission tests): 122 passed (122), 0 skipped.
  - Pure test suite (`vitest.config.ts`): 525 passed (525).
  - All three isolated PostgreSQL 18 databases retained 22 Drizzle migrations.
- Checked `git diff --stat main...025da067` (14 files, no schema/migration/grant/UI changes, no personal paths or private content) and `atelier check` (clean).

### What was not checked

- Compiled TanStack Start web server execution of `submitAskAgentFn` (covered separately by the lead), Kotlin compilation/tests consuming [assistant-submission-v1.json](../../../../android/fixtures/assistant-submission-v1.json), and client UI/emulator/restore trials (scoped to downstream items `lor-181w`, `lor-c62r`, and `lor-08go`).

## Finding 1: Useful: Shared fixture omits uppercase and non-canonical UUID vectors for Kotlin parity

Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: Already fixed in dfe23c37. The shared request and response vectors reject uppercase and shortened UUIDs and accept a generated version 8 observation ID. Review 2-ea6z checked all three cases.

[assistantSubmission.ts](../../../../src/shared/assistantSubmission.ts#L5) enforces lowercase canonical UUIDs via `z.string().uuid().regex(/^[0-9a-f-]+$/)`, and [assistant-submissions.md](../../../../docs/assistant-submissions.md#L35) documents that IDs are lowercase UUIDs. However, the negative ID vectors in [assistant-submission-v1.json](../../../../android/fixtures/assistant-submission-v1.json#L210-L234) and [assistant-submission-v1.json](../../../../android/fixtures/assistant-submission-v1.json#L333-L341) test only non-UUID strings (`"fictional-id"`, `"not-a-uuid"`, `"bad"`). On the JVM, `java.util.UUID.fromString` accepts uppercase hex and non-canonical short segments, so a Kotlin client parser in `lor-c62r` relying solely on `UUID.fromString` would pass every current fixture vector while disagreeing with the server on uppercase or non-canonical `observation_id` / `reply_to` / `id` values. Adding an uppercase UUID (and optionally a short-segment UUID) to `invalid_requests` and `invalid_results` would lock down cross-language parity before Kotlin adoption.
