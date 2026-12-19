# Recover an inbound WhatsApp delivery without a second T3 turn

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

The coordinating thread verified two fresh MCP protocol sessions against an
isolated real T3 server using the same persistent OAuth credential, exact
text, queue mode and request key: both returned the same message ID and run
ID, with one queued turn and the existing pending question intact. The CLI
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
the persistent OAuth credential separately through T3; LoR neither enrolls
nor refreshes it. Its T3 access must permit sending to the configured thread.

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

Restore the original endpoint, credential contents and thread, then allow
the next poll of the same WhatsApp ID. T3 returns its existing acceptance if
it accepted before the crash, or accepts the original call if it did not.
LoR then commits one observation and advances the poll cursor. A clear
refusal, timeout, disconnected response or malformed receipt all retain the
same attempt; none is interpreted as proof that T3 accepted nothing.

Changing credentials, endpoints or threads, or disabling MCP, does not
release an attempt. Even credential rotation within the same OAuth identity
requires restoring the original token contents: LoR cannot independently
prove the rotated token has the same namespace. If the original credential
is revoked or T3's receipt storage is lost, leave the attempt held. Inspect
T3's authoritative message/run records and resolve the specific delivery
before changing recovery state. There is no automatic discard, new-key retry,
or acceptance guess. A reset T3 server at the same URL is outside this
guarantee; keep its identity and receipt database intact during recovery.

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
