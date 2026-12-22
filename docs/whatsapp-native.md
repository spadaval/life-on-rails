# Send to T3 so that a retry cannot arrive twice

Messages from the web and the phone need this ([contract](assistant-submissions.md)). For
WhatsApp it is optional, and the rest of this page describes that use, the inbound
handoff. LoR saves one exact native queue command before authorizing or sending
it. A lost reply or receiver crash replays that command under a fresh session
and recovers the original sequence, provided T3 still has its command receipt.
Acceptance means queued work was accepted, not that a run started or completed.
The saved message ID is LoR's input; the server returns only `{sequence}`.
LoR records no invented run ID or claim that the server echoed its message ID.

## Installation and permission

Set all four values deliberately in LoR's private env file, each on its own
line. Leave both MCP settings empty:

```dotenv
LOR_CHANNEL_T3_NATIVE_BASE_DIR=/absolute/path/to/dedicated-t3-base
LOR_CHANNEL_T3_NATIVE_URL=http://127.0.0.1:PORT
LOR_T3_BIN=/absolute/path/to/installed-t3-executable
LOR_CHANNEL_THREAD=existing-thread-id
LOR_CHANNEL_T3_MCP_URL=
LOR_CHANNEL_T3_MCP_TOKEN_FILE=
```

Point directly to a supported installed CLI owned and executable by the
service user. Root-owned system executables, group- or world-writable
launchers and source launchers are outside this installation contract.
The native URL must be a literal `127.0.0.1` or `[::1]` HTTP origin with an
explicit port and no trailing slash, credentials, path, query or fragment.
Both native settings are required; either alone or any mixed MCP setting
refuses delivery. Empty native settings preserve ordinary/MCP behavior.

The canonical base and its `userdata` directory must exist, be owned by the
service user and private (0700). T3 sets that mode on `userdata`. Check
the base separately before enabling the poller. LoR requires single-link
regular files owned by the service user for `userdata/environment-id`,
`userdata/server-runtime.json` and `userdata/statev2.sqlite`. Symlinks and
world writes are refused. T3 can create its environment ID with mode 0664
under umask 0002. Only that file can be group writable, and only for the
service user's primary group inside these private directories. LoR checks
only the SQLite file's metadata. It never reads that file's contents.
The runtime must name exactly the configured origin and port, a live PID and
a nonempty owner ID. The runtime owner ID may change on a server restart.
It is not the durable receipt identity. The executable's canonical path and
file identity are also pinned in held attempts; a CLI replacement requires
draining first or restoring the original executable for reconciliation.

This runs as the same trusted OS user who owns T3. At dispatch time only,
LoR runs:

```text
T3_BIN auth session issue --scope orchestration:operate --ttl 2m --json --base-dir BASE
T3_BIN auth session revoke SESSION_ID --base-dir BASE
```

Configuration checks do not launch a CLI. Each actual send or replay obtains
its own grant and immediately attempts revocation in `finally`. If LoR is
killed, CLI output is malformed, cleanup fails, or installation identity
changes before cleanup, the issued grant lasts at most its requested two
minutes. There is no stored bearer, background renewal or long-lived token
file. A valid cleanup session ID is retained even when grant validation fails.
An unexpected scope set, expired/overlong expiry, invalid bearer or non-bearer
method refuses dispatch. The CLI's trusted implementation must honor its TTL;
LoR cannot revoke an unknown session ID after unreadable issuance output.

`orchestration:operate` is broad OS-user execution authority, not a per-thread
grant. LoR's fixed queue command narrows its own use, not the authority T3
grants. Neither MCP OAuth nor DPoP credentials are reused. No additional
`orchestration:read` scope is requested: a thread projection cannot establish
receipt-store continuity after lost history. There is no login or change to
T3's grants, policies or receipt database.

The bearer travels only in a loopback POST Authorization header to
`/api/auth/websocket-ticket/rpc`; the one-use ticket is used only in the
in-memory `/ws?orchestrationProtocol=2&wsTicket=...` URL. Neither bearer nor
ticket appears in process arguments, tables, files or diagnostics. Redirects
are refused. Calls use bounded responses/timeouts, one connection and no
automatic resend. Runtime/binding checks bracket issuance, ticket acquisition,
dispatch and acceptance. This trusts the OS user and T3 runtime record in the
same way the owner CLI does; it does not defend against a malicious process
running as that user or atomically prove PID/port ownership against races.

## Receipts and recovery

Before the first CLI call, `sync_cursor` holds a version-2
`channel_t3_attempt:<observation UUID>` record containing native transport,
canonical base, environment, endpoint, thread, executable identity and receipt
file device/inode/birth time. It also holds the exact serialized command and
its SHA-256 checksum, frozen IDs, wrapped text and original observation/media
fields. IDs derive from the WhatsApp event ID, not a bearer, session, message
text or runtime owner ID. Distinct events with identical text remain distinct.

The exact command is `message.dispatch`, `createdBy: user`,
`creationSource: server`, empty attachments,
`dispatchMode: {type: queue_after_active}` and `explicitQueue: true`.
No pending question is answered, no fresh context is selected, no model or
runtime mode is changed, and no sender thread or MCP invocation scope is
invented. Existing inbound wrapping and media paths retain their trust
boundary: message text is data. App and dashboard
messages use the same command with [their own ids](assistant-submissions.md). Outbound
messages, thread launch and the WhatsApp API remain on their existing paths.

Preparation commits separately from the send. Native, MCP and ordinary
receivers share the per-event PostgreSQL lock. After a validated acceptance,
the observation and attempt removal commit together; the poll cursor moves
afterward. If the observation write fails or the receiver dies, retry exactly
the saved command with a newly issued grant. Never regenerate its key, rewrap
text, redownload media, add new context or infer non-acceptance from timeout,
expiry, refusal, closed socket or server error. A stored T3 rejection may keep
rejecting that key and requires inspection, not a replacement ID.

For an outage, keep configuration and both databases unchanged, restore the
same live server and poll again. View held LoR attempts with an authorized
query in LoR's database (these contain message text, so keep output private):

```sql
SELECT name FROM sync_cursor WHERE name LIKE 'channel_t3_attempt:%';
```

Missing/replaced T3 files, changed environment/base/endpoint/thread/executable,
corrupt commands, mismatched keys and transport switches hold the original
attempt without a CLI fallback. Restore the original binding and retained
receipts before retrying. Never remove held rows to clear an error. Back up
LoR's pending records together with T3's original receipt history. Loss of
LoR's saved commands can lose the original bytes even when deterministic IDs
remain, so restoring only one side is not a safe recovery procedure.

**In-place database restore is not detectable by file identity.** Restoring,
truncating, editing or deleting receipts within the same inode can preserve
all checked metadata. Stop the poller before any such operation, including a
restore of LoR itself. Hold affected attempts for operator reconciliation of
their original acceptance; an unchanged environment ID, endpoint or file
identity is not proof after a restore. Do not resume until the original
receipt history has been established. This version adds no automatic
reconciliation or SQL inspection of T3. A host filesystem's stable file
identity and the operator's continuity boundary are explicit requirements.

For old MCP attempts, restore their original endpoint, credential and thread
and resolve them there. MCP command keys depend on the OAuth session namespace;
native IDs cannot stand in for old MCP keys. Drain while the original session
is valid, then stop the poller and re-enroll deliberately with native settings.
Expired or lost MCP identity requires reconciliation of its prior acceptance.
Likewise, resolve any uncertain ordinary CLI send before enrollment.

For reversal, stop new inbound work, drain held attempts, stop the poller,
verify the query returns no rows, then clear both native settings. Configure
MCP deliberately or resume ordinary CLI delivery. Existing observations,
media and the poll cursor survive. An undrained reversal refuses delivery.
The default CLI still has its earlier acceptance/observation duplication gap.

## Bounded fictional verification

The adapter follows T3's native Effect RPC contract (`Request`/`Exit`/`Success`,
not JSON-RPC). The separate authorized interoperability proof exercised
0.1.16 source and packaged `0.1.17-nightly.20261217.6373`: replay after session
revocation/rotation returned the same sequence and left pending questions
open. The integrated receiver was then checked with that same packaged
nightly, its real 0664 environment ID, a private temporary base and a
fictional Replay thread. A disposable database trigger refused the
observation insert after dispatch. The receiver retained the attempt.
After restarting the server, removing the trigger and repeating the event,
the observation matched the original receipt sequence. Messages and runs
each rose from four to five on the first dispatch and stayed at five.
Both two-minute dispatch grants were revoked. The two original questions
were still pending. The restart cancelled the new run, which demonstrates
why recovering acceptance says nothing about completed work. A third
delivery did no work. Other releases still need their own compatibility
check.

`tests/fixtures/t3-native.ts` implements a fake CLI, ticket endpoint and raw
WebSocket peer. `tests/db/channel-native.test.ts` drives the real coordinator,
including killing a child receiver after acceptance. Run tests serially with
`LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1`, and both `DATABASE_URL` and
`LOR_TEST_DATABASE_URL` naming the same disposable `_test` database:

```sh
pnpm test:db tests/db/channel-native.test.ts tests/db/channel-mcp.test.ts tests/db/channel.test.ts
pnpm test tests/channel tests/shared/channel.test.ts --no-file-parallelism
pnpm typecheck
```

For a separately authorized fresh fictional local T3 server, prepare its
private base and existing devReplay thread using its supported interfaces.
Keep it isolated from real profiles/providers and external networking. Use
explicit native settings above, empty MCP/channel-key settings, `/dev/null`
config, no jobs and matching disposable test DB URLs. Then run one event:

```sh
node --import tsx scripts/whatsapp-native-probe.ts --synthetic wamid.synthetic.example 'fictional message'
```

It refuses non-synthetic IDs and ordinary database/config settings, performs
one poll, prints only a handled count and exits. Its WhatsApp download,
upload and send methods always refuse; mark-read is local. The harness never
starts a server or provider. Repeat the same event for recovery; a new event
requires a new ID. The probe's CLI is the configured executable, so a real
server test still needs explicit owner authorization and proper isolation.
