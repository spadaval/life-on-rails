---
schema: atelier.item
schema_version: 3
id: lor-wny6
title: Reconcile an accepted WhatsApp message after a crash before handing it to T3 again
status: changes_requested
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A24967f8b-a725-411b-8e4e-925bb3ad0339
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T17:32:33.196Z
---

## Goal

A repeated inbound WhatsApp message must not trigger two assistant turns
when the receiving transport can identify the first acceptance. At
cc6b5108 the long-poll bridge chose at-least-once delivery. A simulated
receiver accepted one message and exited the process inside `pollOnce`.
On restart there were two acceptances and one observation. A third poll
delivered nothing. A second turn can repeat an action or answer a newly
pending question, so it is unsafe to assume that replay is harmless.

## Ready for review

- [x] Confirm the real T3 transport supports a stable caller-supplied key or a durable way to reconcile acceptance. Exercise a busy thread and a pending question. If the transport lacks that contract, name the prerequisite and keep delivery semantics unchanged until it exists.
- [x] Using that verified contract, interrupt after acceptance before recording the receipt. Resuming from the same WhatsApp ID yields one queued turn, one observation and an advanced cursor.
- [x] A refusal before acceptance permits delivery. Identical text with distinct IDs is delivered twice. Concurrent attempts with one ID cannot enqueue two turns.
- [x] Preserve existing history. Update the channel section of the product spec and the receive comment with the actual guarantees and recovery behavior.

## Scope

The inbound WhatsApp bridge (`pollOnce`, `receive` and the T3 transport)
in `src/server/channel/channel.ts`. Use synthetic messages and no external
sends. Today's `t3 thread send` exposes no request key. A local marker
or a fake with stronger guarantees cannot establish acceptance. The app
inbox and dashboard lack an external event ID and need their own caller
contract. Mail retries after partial effects belong to lor-doyc.

## Report

Inbound WhatsApp can now recover T3 acceptance after a crash without enqueuing
a second turn, when explicitly configured to use authenticated local MCP.
Both new settings default to empty. Installation, app/dashboard replies,
outgoing messaging and new-thread launches retain their existing transport.

Two fresh MCP protocol sessions on an isolated T3 server
using the same unexpired OAuth credential, exact payload, queue mode and
client request ID returned the same message ID and run ID. There was one queued
turn and the pending question remained intact. I checked the corresponding T3
source contract in `OrchestratorMcpService.ts`, `McpOAuth.ts`, `cli/thread.ts`
and `AcpMcpStdioBridge.ts`. This is stronger than the CLI alone, which supplies
no caller retry key and can answer pending questions.

Before its first network call, LoR commits the exact wrapped queue arguments
and original observation fields in one temporary `sync_cursor` entry. The
binding records endpoint, thread and a credential fingerprint, never the token.
The token is read only from a dedicated owned 0600 regular file. Endpoint
validation permits only explicit loopback HTTP `/mcp` URLs with a port; redirects
are refused. Calls and response sizes are bounded. Fresh HTTP protocol sessions
retain the same authenticated request namespace. The same WhatsApp-derived
key and saved payload recover an existing T3 receipt. Observation, receipt and
attempt removal commit together; the poll cursor moves afterward. Existing
observations and cursor names are preserved. Postgres locks serialize receivers,
including a concurrent process attempting to downgrade to the CLI.

Validation used only synthetic messages, local HTTP protocol fixtures and the
coordinator's dedicated disposable database, with the requested `/dev/null`
configuration, no jobs and explicit test database URLs/socket. No owner
configuration or credentials, real messages, live service or heavy builds were
used. Results:

- `pnpm test`: 425 tests passed in 47 files.
- `pnpm test:db tests/db/channel-mcp.test.ts tests/db/channel.test.ts`: 28 tests passed in two files.
- `pnpm typecheck`, `git diff --check` and `atelier check` passed.
- A spawned synthetic probe worker is killed after the fixture records T3
  acceptance. Its restart uses a fresh protocol session and the identical
  call, producing one accepted turn, one observation and an advanced cursor.
- Refusal, disconnect after acceptance, changed context/media, concurrent
  delivery, distinct IDs with identical text, malformed receipt, corrupt local
  state, redirects, private credential files and configuration changes are
  exercised. Existing history and ordinary app replies retain their behavior.

`docs/whatsapp-mcp.md` documents setup, restoration of a held binding, limits,
and independent verification through `scripts/whatsapp-mcp-probe.ts`. That
bounded opt-in command accepts only a synthetic WhatsApp ID, explicit local
MCP configuration and matching disposable `_test` database URLs, and its port
refuses outgoing operations. In a second trial against a real isolated devReplay server we
forced SQL to refuse the observation after T3 accepted the queue call. One
saved attempt remained, without an observation or cursor advance. Changing
threads refused. Restoring the original binding recovered the first run ID,
recorded one observation and advanced the cursor. A third poll handled zero.
T3 still had one queued turn and the earlier question was still open.

Review found that the outer handlers masked the safe diagnostics. Six of
30 focused cases failed before the fix. All 30 passed afterward, including
HTTP 401, tool refusal, malformed receipt, invalid credential and absent
env file. The fixture now checks the thread on replay as T3 does, leaving
payload fidelity to LoR. The full suites passed 294 database tests and 425
unit tests. Typechecking and repository checks passed.

The default CLI still has its acceptance gap. An already
unconfirmed CLI call cannot acquire an acceptance identity retroactively.
Pending MCP attempts stop on endpoint, credential or thread changes and on
downgrade. Recovery needs the original credential contents and T3's durable
receipt database. The 30-day OAuth credential cannot be refreshed.
Re-enrollment changes the retry namespace. Expiry, revocation, a saved
rejection or missing server receipts require authoritative inspection.
No automatic release or credential refresh is provided. A reset server at the
same URL cannot be distinguished locally. Live enablement is an operator step
after independent review and synthetic real-server verification.

### Responses

- 1-dyn3.1: fixed in e8b4a3ad54f9245c3f417814889ae06a251f1b53
- 1-dyn3.2: fixed in e8b4a3ad54f9245c3f417814889ae06a251f1b53
- 1-dyn3.3: fixed in e8b4a3ad54f9245c3f417814889ae06a251f1b53
