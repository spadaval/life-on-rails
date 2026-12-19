---
schema: atelier.review
schema_version: 3
round: 2
commit: 45db5fca7834fa8a476fa7c47be1f2ef756a9c52
reviewers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3Acad1f10b-c240-45e6-81c5-5aaaa459b48e
model: null
verdict: approve
created_at: 2026-12-19T20:44:53.814Z
---

## Summary

Reviewed the full change `main...45db5fca7834fa8a476fa7c47be1f2ef756a9c52` and the round-2 fix commit `e8b4a3ad54f9245c3f417814889ae06a251f1b53` across `src/server/channel/t3-mcp.ts`, `src/server/channel/channel.ts`, `src/server/env.ts`, `scripts/whatsapp-mcp-probe.ts`, `tests/db/channel-mcp.test.ts`, `tests/fixtures/t3-mcp.ts`, `docs/whatsapp-mcp.md`, `docs/v2-product-engineering-spec.md`, `docs/assistant-workspace.md`, `.env.example`, and `.atelier/items/lor-wny6/item.md`.

Checks run offline against the disposable test database (`LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, `PGHOST=/tmp/os-routing.6wpTxXxx/pg-system-socket`, matching `DATABASE_URL` and `LOR_TEST_DATABASE_URL` on `life_on_rails_test`):
- `pnpm test:db tests/db/channel-mcp.test.ts tests/db/channel.test.ts`: 30/30 passed (2 files), including the `SIGKILL` crash-recovery probe, concurrency, CLI downgrade blocking, config/identity/corrupt-state holds, HTTP 401 and tool-refusal diagnostics, missing/aliased `ENV_FILE` handling, private file checks, and legacy history/in-app reply isolation.
- `pnpm test`: 425/425 passed (47 files).
- `pnpm typecheck`, `git diff --check main...45db5fca7834fa8a476fa7c47be1f2ef756a9c52`, and `atelier check`: all passed.
- Direct offline synthetic probes against `src/server/channel/t3-mcp.ts` verifying hardlink refusal, invalid loopback ports (`0`, `70000`), `unsupported MCP handshake`, `RPC refused or failed`, and malformed JSON (`transport or protocol failure`) all surface their distinct sanitized `McpFailure` messages without leaking credentials, paths, or server bodies.

Could not check directly in this offline review pass: an independent live T3 `devReplay` server run (kept offline per review constraints; T3's source contract was verified in round 1 and the isolated `devReplay` trial is documented in the item report and `docs/whatsapp-mcp.md`).

All three round-1 `fix now` findings (plus deferred `1-dyn3.4`) are resolved cleanly, and no new issues were found.

## Finding 1: Important: T3 OAuth 30-day token expiry and non-rotatable namespace are omitted and misstated
Recommendation: fix now
Was: 1-dyn3.1
Response: fixed in e8b4a3ad54f9245c3f417814889ae06a251f1b53
Now: fixed

Verified in `docs/whatsapp-mcp.md` ("Before the credential expires" and recovery notes), `docs/v2-product-engineering-spec.md`, `.env.example`, `src/server/channel/t3-mcp.ts`, and `.atelier/items/lor-wny6/item.md`: the 30-day client session TTL, absence of refresh tokens, peer-link-only auto-renewal, new `requestNamespace` on re-enrollment, and drain-before-re-enrollment procedure are now documented accurately, and the earlier "persistent" / in-namespace rotation wording is removed.

## Finding 2: Important: T3 in-dispatch refusals persist a rejected command receipt that permanently blocks same-key retries
Recommendation: fix now
Was: 1-dyn3.2
Response: fixed in e8b4a3ad54f9245c3f417814889ae06a251f1b53
Now: fixed

Verified in `docs/whatsapp-mcp.md`, `docs/v2-product-engineering-spec.md`, `.atelier/items/lor-wny6/item.md`, and `tests/fixtures/t3-mcp.ts`: the docs now distinguish pre-dispatch refusals (retryable on the same key) from in-dispatch failures that commit a `rejected` command receipt (permanently blocking same-key replays and requiring local inspection), and both the docs and test fixture accurately reflect that T3 checks `threadId` on receipt replay while LoR's saved attempt enforces payload fidelity.

## Finding 3: Important: Outer catch blocks in `t3-mcp.ts` swallow all sanitized `fail()` diagnostics
Recommendation: fix now
Was: 1-dyn3.3
Response: fixed in e8b4a3ad54f9245c3f417814889ae06a251f1b53
Now: fixed

Verified in `src/server/channel/t3-mcp.ts` and `tests/db/channel-mcp.test.ts`: `fail()` now throws a dedicated `McpFailure` subclass that both outer `catch` blocks rethrow while continuing to replace raw `fs`/`fetch`/`JSON.parse` errors with safe generic diagnostics (`call timed out`, `transport or protocol failure`, `cannot read the dedicated protected credential file (0600)`). Tests and direct offline checks confirm distinct, non-leaking diagnostics for HTTP 401, tool refusal, missing receipt, RPC error, bad handshake, invalid credential format, bad permissions/hardlinks, and `ENV_FILE` aliasing. Also verified that `statSync(ENV_FILE, { throwIfNoEntry: false })` with `(dev, ino)` comparison resolves the round-1 deferred `1-dyn3.4` missing-`ENV_FILE` issue cleanly.
