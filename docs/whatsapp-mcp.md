# Recover an inbound WhatsApp delivery without a second T3 turn

For new installations that need recovery across expiring sessions, use the
[short-lived native receipt transport](whatsapp-native.md). Drain and reconcile
old MCP attempts before switching; native IDs cannot recover their receipts.

This transport is opt-in and applies only to inbound WhatsApp. Installation,
app/dashboard replies, new-thread launches and outgoing messages keep their
existing behavior. No new listener or job is installed.

## Contract and setup

The T3 contract is `t3_thread_send` with `mode: "queue"`, a caller-supplied
`clientRequestId`, and identical arguments on every retry. T3 scopes the key
to its authenticated client identity. An HTTP MCP session ID is not that
identity. The implementation was checked against T3's `sendToThread` in
`OrchestratorMcpService.ts`, the OAuth authenticator in `McpOAuth.ts`, and the
CLI's session/queue call in `cli/thread.ts` and `AcpMcpStdioBridge.ts`.

Two fresh MCP protocol sessions on an isolated T3 server returned the same
message ID and run ID for the same credential, text, mode and key. Forcing a
database error after T3 accepted the probe left one pending attempt, no
observation and no cursor advance. Restoring the binding recovered that same
run, wrote one observation and advanced the cursor. The next poll handled
nothing. The earlier question remained open with one queued turn. The CLI
alone supplies no caller retry key and can answer a pending question.
LoR's local HTTP fixtures test its use of this contract, not T3's implementation.

Configure both settings in LoR's private env file:

```dotenv
LOR_CHANNEL_T3_MCP_URL=http://127.0.0.1:PORT/mcp
LOR_CHANNEL_T3_MCP_TOKEN_FILE=/absolute/private/path/to/lor-whatsapp-oauth-token
```

Replace the placeholders deliberately. The URL accepts only literal
`127.0.0.1` or `[::1]`, HTTP, an explicit port, and exactly `/mcp`. There is no
server discovery, redirect following or CLI authentication fallback. The raw
OAuth access token belongs in a dedicated regular file, owned by the service
user, mode 0600, in a private directory. Symlinks and hardlinks are refused.
Never put it in the env file, database, command arguments or logs. Provision
a dedicated OAuth client through T3 with access to send to the configured
thread. LoR does not enroll clients or refresh credentials.

### Before the credential expires

In the tested T3 version, a standard MCP client session expires in **30 days**.
Check `expires_in` when enrolling. T3 issues no refresh token. Only peer links
auto-renew. A replacement token starts a new client session and therefore a
new retry namespace, even with an identical client name. See T3's
`EnvironmentAuth.ts`, `McpOAuth.ts` and `SessionStore.ts`.

Before expiry, stop new inbound work and drain any pending attempts using
the original credential. Stop the poller, verify the held-attempt query below
returns no rows, then replace the token file and resume. If any rows remain,
follow the recovery steps first. Re-enrolling cannot recover old receipts.

Leave both settings empty to keep the existing CLI transport. A partially
configured MCP transport refuses inbound delivery. Do not switch transports
while a default CLI delivery is unconfirmed: old CLI attempts have no durable
acceptance identity that can be reconstructed afterward.

## What survives a restart

Before its first MCP call LoR saves a `channel_t3_attempt:<observation UUID>`
entry in `sync_cursor`. It holds the exact call, the original observation
fields, endpoint, thread, and SHA-256 credential fingerprint. No credential or
ephemeral MCP session ID is stored. Retrying does not rewrap the message,
download its attachment again, or add context that arrived after acceptance.
This matters because T3's receipt applies to that original call.

The saved attempt commits before network delivery. Postgres serializes
receivers for the same WhatsApp ID. A successful acceptance receipt, the
existing stable-ID observation and removal of the attempt commit together.
The receipt's message ID and run ID live in the observation's `payload.t3`.
Only after every message in the poll succeeds does its original cursor move.
Historical observations are neither rewritten nor reenqueued. Distinct
WhatsApp IDs with identical text are distinct calls.

The HTTP call has a 20-second total deadline and a 1 MiB response limit;
session cleanup has a separate 2-second deadline. JSON and SSE responses are
supported. Errors never echo a server response, credential or payload.

## Recover a held attempt

Stop configuration changes and inspect the saved binding locally:

```sql
SELECT name, token::jsonb->'binding' AS binding
FROM sync_cursor WHERE name LIKE 'channel_t3_attempt:%';
```

Preserve the original endpoint, thread, bearer and T3 receipt database.
LoR keeps the exact saved call because T3's receipt replay checks the thread
but does not check the message text. An accepted message returns its original
receipt when the same credential and key are used again. A timeout or broken
reply is ambiguous. The next poll can retry the original call safely while
the binding and receipts are intact.

- A refusal **before dispatch** without a command receipt can succeed on the
  same key after fixing the cause.
- A failed dispatch may commit a **rejected** command receipt. T3 refuses
  every replay of that key. A tool error alone does not distinguish these
  cases. Inspect T3's command receipt and message/run records locally if a
  refusal persists. See `Orchestrator.ts`, `dispatchOnce` and
  `OrchestratorCommandPreviouslyRejectedError`.
- HTTP 401 can indicate expiry or revocation. Restore the same still-valid
  credential if it was misplaced. An expired credential, lost receipt store
  or server reset requires manual reconciliation of the specific delivery.

Leave the attempt held when acceptance is uncertain. Switching to the CLI,
changing threads or installing a new token cannot release it. Never delete an
attempt or issue a fresh request key just to clear the queue. LoR preserves
the attempt and cursor until it has an acceptance receipt.

## Verify without WhatsApp or a live assistant

Run `pnpm test:db tests/db/channel-mcp.test.ts tests/db/channel.test.ts`
against a dedicated disposable test database, with `LOR_ENV_FILE=/dev/null`
and `LOR_NO_JOBS=1`. The tests use a local HTTP MCP fixture and actually kill
a worker after acceptance. They also cover concurrency, refusals, exact
payload recovery, identity/configuration changes, JSON/SSE, redirects,
malformed receipts, private files, unchanged history and ordinary app replies.

For an independent real-protocol check, use an isolated T3 **devReplay**
server and synthetic thread, a disposable `_test` database with LoR migrations,
and a dedicated credential for that server. Never use the owner configuration,
ordinary assistant thread or a real messaging port. Set `DATABASE_URL` and
`LOR_TEST_DATABASE_URL` to the same disposable database, then explicitly set
the two MCP settings and `LOR_CHANNEL_THREAD` for that synthetic thread.
Keep `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1` and `LOR_CHANNEL_KEY=`.

```sh
pnpm exec tsx scripts/whatsapp-mcp-probe.ts --synthetic wamid.synthetic.gap 'Synthetic protocol verification'
```

This bounded command runs one synthetic inbound poll and exits. Its port
refuses every outgoing send/upload/download and never contacts WhatsApp.
Repeat with the same ID to verify the completed observation suppresses replay.
Use a different synthetic ID to verify distinct messages.

To force the acceptance/observation gap against that isolated server, install
this temporary fault in the disposable database **before** the first call:

```sql
CREATE FUNCTION synthetic_channel_gap() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.payload->>'wamid' = 'wamid.synthetic.gap' THEN
    RAISE EXCEPTION 'synthetic acceptance/observation gap';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER synthetic_channel_gap BEFORE INSERT ON observation
FOR EACH ROW EXECUTE FUNCTION synthetic_channel_gap();
```

The command fails after T3 accepts. Verify one saved attempt and no inbound
observation/cursor advance. Record the single queued message/run from T3
through an independent synthetic MCP client. Remove the fault:

```sql
DROP TRIGGER synthetic_channel_gap ON observation;
DROP FUNCTION synthetic_channel_gap();
```

Run the exact same probe again. Verify the recovered observation's `payload.t3`
matches the original T3 receipt, the attempt is gone, and `channel_offset`
equals `1`. T3 must still show one queued turn and the original question.
To check the pending-question behavior, prepare that question in the isolated
devReplay thread before the first call. This probe never answers it: queue
mode is explicit. Finally remove the disposable database, server and credential
through their own test setup. Live enablement is a separate operator step.
