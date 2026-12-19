---
schema: atelier.review
schema_version: 3
round: 1
commit: 0b99a3253c344eb731fcba1e61aedc270e59eae3
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A46d01408-4b84-4993-a537-1594635ff8e6
model: null
verdict: changes
created_at: 2026-12-19T20:30:07.906Z
---

## Summary

Reviewed `main...0b99a3253c344eb731fcba1e61aedc270e59eae3` (`src/server/channel/t3-mcp.ts`, `src/server/channel/channel.ts`, `src/server/env.ts`, `scripts/whatsapp-mcp-probe.ts`, `tests/db/channel-mcp.test.ts`, `tests/fixtures/t3-mcp.ts`, `docs/whatsapp-mcp.md`, `docs/v2-product-engineering-spec.md`, `docs/assistant-workspace.md`, `.env.example`) and verified the real T3 contract directly against `../t3-library-work` (`OrchestratorMcpService.ts`, `ThreadManagementService.ts`, `Orchestrator.ts`, `CommandPolicy.ts`, `CommandReceiptStore.ts`, `ProjectionMaintenance.ts`, `McpHttpServer.ts`, `McpOAuth.ts`, `EnvironmentAuth.ts`, `SessionStore.ts`, `cli/thread.ts`, `AcpMcpStdioBridge.ts`, `packages/contracts/src/orchestratorMcp.ts`).

Checks run with `LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1` against the isolated disposable test database (`PGHOST=/tmp/os-routing.6wpTxXxx/pg-system-socket`, matching `DATABASE_URL` and `LOR_TEST_DATABASE_URL`):
- `pnpm test:db tests/db/channel-mcp.test.ts tests/db/channel.test.ts`: 28/28 passed (2 files), including the spawned `SIGKILL` crash-recovery probe, concurrency, CLI downgrade blocking, changed endpoint/credential/thread/partial/disabled config holds, corrupt attempt hold, redirects, JSON/SSE, legacy history preservation, and in-app reply isolation.
- `pnpm test`: 425/425 passed (47 files).
- `pnpm typecheck` and `atelier check`: passed.
- Direct synthetic reproductions of `localMcp` with an invalid token in a valid `0600` file and with a nonexistent `LOR_ENV_FILE`.

Verified against `../t3-library-work`:
- **Pending question preservation:** confirmed. Unlike `t3 thread send` (`cli/thread.ts:1277`), direct MCP `t3_thread_send` with `mode: "queue"` dispatches `queue_after_active` (`explicitQueue: true`). A thread waiting on a pending question has a run in `waiting` status (`isActiveRun` in `CommandPolicy.ts:156-163`), so the send queues a new run behind it without answering or disturbing pending `runtimeRequests`.
- **Command ID & namespace derivation:** confirmed. `McpOAuth.ts:645` sets `requestNamespace: "client:" + client.sessionId`, independent of ephemeral HTTP `mcp-session-id`. `OrchestratorMcpService.ts:926-990, 4231-4252` derives stable `commandId` and `messageId` from `(requestNamespace, "thread-send", clientRequestId)`. LoR's 36-char UUID v8 `stableId("channel", m.id)` satisfies `OrchestratorMcpClientRequestId`.
- **Payload binding:** confirmed with nuance. `Orchestrator.ts:18808-18817` checks `receipt.threadId === dispatchThreadId` on replay, not `message` text. LoR's two-phase `sync_cursor` persistence of `{ binding, call, observation }` before the first HTTP call is therefore what ensures retries send identical wrapped text/media/context and commit observations matching what T3 actually received.
- **Receipt persistence:** confirmed. `orchestration_command_receipts` has no TTL; `ProjectionMaintenance.ts:384-473` only prunes legacy v1 receipts (`command_type = 'legacy'`).
- **Concurrency, locks, credential storage, migration:** Postgres `pg_advisory_xact_lock(hashtextextended(id, 0))` serializes both MCP transactions and concurrent CLI downgrade attempts across connections; raw tokens are never written to DB (`sha256` fingerprint only) or echoed on error; existing `observation` rows and cursor names (`channel_offset`, `channel_recipient`, `channel_inbox_read`) are untouched; `scripts/whatsapp-mcp-probe.ts` enforces strict synthetic/disposable guards.

## Size

- **Complexity:** medium — adds a dedicated loopback HTTP MCP client, two-phase `sync_cursor` attempt state, cross-process Postgres advisory locking on both MCP and CLI paths, a synthetic probe script, and an operator recovery guide.
- **Value:** high — closes the inbound WhatsApp crash-after-acceptance duplicate-turn gap when opted in while preserving pending questions, existing history, and default CLI behavior.
- **Risk of merging it:** medium — opt-in (defaults empty) with fail-closed recovery guards, but once enabled, omitted T3 key-lifetime/rejected-receipt limits and swallowed error diagnostics will mislead operators in normal operation and recovery.

## Finding 1: Important: T3 OAuth 30-day token expiry and non-rotatable namespace are omitted and misstated

Recommendation: fix now

In `../t3-library-work`, standard OAuth MCP client credentials are not indefinite:
- `apps/server/src/auth/EnvironmentAuth.ts:90, 1759` issues MCP client sessions with a fixed `MCP_CLIENT_SESSION_TTL = Duration.days(30)`.
- `apps/server/src/auth/EnvironmentAuth.ts:1724` renews sessions on use only for `peerLink === true` (`if (session.peerLink !== true || session.expiresAt === undefined) return client`). Ordinary OAuth tokens never auto-renew.
- `apps/server/src/auth/McpOAuth.ts:597-602` returns only `{ access_token, token_type: "Bearer", expires_in, scope }` (no refresh token).
- `apps/server/src/auth/SessionStore.ts:730-733`, `McpOAuth.ts:645`, and `McpHttpServer.ts:1985-1988` assign every new OAuth sign-in a fresh random `sessionId`, producing a new `requestNamespace` (`client:<sessionId>`). There is no credential rotation within an existing OAuth identity.

LoR's docs and comments (`docs/whatsapp-mcp.md:35-37, 81-89`, `docs/v2-product-engineering-spec.md:465`, `.env.example:73-77`, `src/server/channel/t3-mcp.ts:1-2`) describe this as a "persistent OAuth credential" without stating the 30-day hard expiry, and `docs/whatsapp-mcp.md:82-83` states: "Even credential rotation within the same OAuth identity requires restoring the original token contents: LoR cannot independently prove the rotated token has the same namespace."

In normal use, the credential will expire every 30 days, halting inbound WhatsApp delivery with HTTP 401 until re-enrolled. Re-enrollment changes `requestNamespace`, so any unconfirmed attempt held across token expiry cannot be recovered by retrying with the new token and requires manual inspection in T3; proactive re-enrollment is safe only when no `channel_t3_attempt:*` row is pending. Document the actual 30-day T3 session lifetime, non-renewability, new-namespace behavior on re-enrollment, and clean-re-enrollment procedure accurately in `docs/whatsapp-mcp.md` and `docs/v2-product-engineering-spec.md`.

## Finding 2: Important: T3 in-dispatch refusals persist a rejected command receipt that permanently blocks same-key retries

Recommendation: fix now

Verified against `../t3-library-work`:
- Pre-dispatch refusals (`OrchestratorMcpService.ts:4226-4229`, `ThreadManagementService.ts:989-1057`) and mode/ceiling/steer-question refusals (`Orchestrator.ts:18948-18967`) write no command receipt, so retrying with the same `clientRequestId` permits delivery once the condition clears.
- However, any other error during `dispatchOnce` (`Orchestrator.ts:18973-19015` — for example, `OrchestratorDispatchError` when a thread is still preparing its worktree at `Orchestrator.ts:9116`, has a pending merge-back transfer at `9186`, fails `ensureQueuedMessages` at `9226`, or fails `prepareRootRunScope` at `9276`) calls `eventSink.commitRejectedCommand(...)`, durably recording `status: "rejected"` for that `commandId` in `orchestration_command_receipts`.
- Every subsequent retry with the same `clientRequestId` then hits `replayCommandReceipt` (`Orchestrator.ts:18801-18806`) and fails forever with `OrchestratorCommandPreviouslyRejectedError`, which `OrchestratorMcpService.ts:4268` wraps as generic `orchestration_error` (`isError: true`).

LoR's fixture (`tests/fixtures/t3-mcp.ts:50`) and test (`tests/db/channel-mcp.test.ts:131-140`) only model a non-persisted `thread_not_sendable` refusal, and `docs/whatsapp-mcp.md:75-79` asserts unconditionally that "T3 returns its existing acceptance if it accepted before the crash, or accepts the original call if it did not" and "A clear refusal ... retains the same attempt." Because T3 does not expose a distinct error code for a confirmed rejected receipt, LoR is right not to auto-discard the saved attempt or rotate `clientRequestId`; however, the spec, recovery guide, and report should accurately qualify the refusal guarantee (pre-dispatch and mode/ceiling refusals retry cleanly; an in-dispatch refusal recorded as a `rejected` receipt in T3 permanently burns that `clientRequestId` and requires authoritative inspection and manual resolution in T3/LoR). Also note in `tests/fixtures/t3-mcp.ts` / `docs/whatsapp-mcp.md` that real T3 validates `threadId` on receipt replay (`Orchestrator.ts:18810`) rather than returning HTTP 409 on changed message text, so LoR's saved attempt is what guarantees identical payload/observation binding.

## Finding 3: Important: Outer catch blocks in `t3-mcp.ts` swallow all sanitized `fail()` diagnostics

Recommendation: fix now

In `src/server/channel/t3-mcp.ts`, both `localMcp()` (lines 47–56) and `queue()` (lines 117–133) wrap calls to `fail(...)` inside broad `try { ... } catch { return fail(...); }` blocks:
- In `localMcp()`, `"the credential must have its own file"` (line 48), `"credential file must be an owned, private regular file (0600)"` (line 52), and `"invalid credential file"` (line 54) are all caught on line 56 and replaced with `"cannot read the dedicated protected credential file (0600)"`. Reproduced with a valid `0600` file containing `"short"`, which logged `"cannot read the dedicated protected credential file (0600)"`.
- In `queue()`, `"HTTP ${response.status}"` (line 114, e.g. `HTTP 401` when the 30-day token expires), `"unsupported MCP handshake"` (line 121), `"tool refused or failed"` (line 128), `"missing acceptance receipt"` (line 131), and all `rpcResult()` failures (lines 68, 76, 77, 83, 98) are all caught on line 133 and replaced with `"call failed or returned an invalid acceptance receipt"`.

Because `runChannelLoop` (`src/server/channel/channel.ts:611-614`) logs and deduplicates only this error string, an operator cannot distinguish an expired 30-day token (`HTTP 401`), a T3 tool refusal, a malformed receipt, or a bad token format from a generic network failure, even though `fail()` was already written to emit safe, non-secret diagnostics. Throw a dedicated `McpError` subclass from `fail()` and rethrow `McpError` in both `catch` blocks while continuing to replace raw `fs`/`fetch`/`JSON.parse` errors with generic messages, and add tests asserting the distinct sanitized errors.

## Finding 4: Useful: `localMcp` fails when `ENV_FILE` does not exist on disk

Recommendation: defer

`src/server/channel/t3-mcp.ts:48` calls `realpathSync(ENV_FILE)` unconditionally:

```ts
if (realpathSync(tokenFile) === realpathSync(ENV_FILE)) fail("the credential must have its own file");
```

`src/server/env.ts:11` explicitly permits `ENV_FILE` to be absent (`if (existsSync(ENV_FILE))`). When `ENV_FILE` does not exist (for example, in a test or deployment that supplies environment variables directly without a file at `LOR_ENV_FILE`), `realpathSync(ENV_FILE)` throws `ENOENT`, which line 56 catches and turns into `"cannot read the dedicated protected credential file (0600)"` even when `tokenFile` is a valid owned `0600` regular file (reproduced directly). Only compare against `realpathSync(ENV_FILE)` when `ENV_FILE` exists (or catch `ENOENT` on `ENV_FILE` alone).
