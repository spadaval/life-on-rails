# Changing where new assistant jobs start

`LOR_ASSISTANT_DIR` changes where the next assistant jobs start. It does not
move the inbox conversation, wiki pages, attachments or outstanding work.
The default remains `~/google/assistant`. This guide describes an offline
rehearsal and the boundaries of a later owner-directed live switch. Item
lor-ll5s changes no running service, live configuration or agent page.

Set a literal absolute path in the env file, quoting spaces:

```dotenv
LOR_ASSISTANT_DIR="/absolute/path/to/assistant workspace"
```

The process value wins over the file, including an explicitly empty value.
An absent process key allows the file setting. An empty file setting or a
missing default env file restores the old default. `LOR_ENV_FILE` selects a
different file; an explicitly selected missing/unreadable file is an error.
No shell expansion occurs, so `~`, `$HOME` and command substitution are not
path shortcuts. The directory must exist, be readable and searchable, and
be absolute. Directory symlinks resolve to their physical destination.
Invalid choices fail; there is no fallback to another workspace.

The four timers read at each invocation, without sourcing the file or
exporting its other values. `run-agent.sh` also validates when called
directly. The server loads its environment at startup; changing the env
file requires restarting the server to change its selected directory.
Existing running jobs keep their directory and instructions. The helper
validates only when launching, so a missing directory does not prevent the
server from starting or receiving inbox replies. Existing systemd unit
files need no change or daemon reload for the setting alone. A unit-file
change would require `daemon-reload`; it is separate from this setting.

Each new job selects the assistant role in its prompt: load `lor`, run
`lor context --md`, read `lor page read agent --md`, then follow the current
page for the job and reaching the owner. A queued worker must first call
its versioned `lor work begin`; a refused claim stops there. No runner
writes `AGENTS.md`, `CLAUDE.md` or other role files. The destination can have
none. Its existing project instructions still apply; keep ordinary
sessions independent and inspect any existing standing instructions before
choosing a destination. The directory is not a new authority for the role.

## Readers and writers that stay in place

| Record or configuration | Readers | Writers and continuity |
| --- | --- | --- |
| `LOR_ASSISTANT_DIR` | Brief, nightly, work, mail via `runner/launch.mjs`; `t3StartThread` in the server (no current caller) | Operator sets one env-file value. Timer process overrides and the server's startup environment can still mask it. |
| `LOR_CHANNEL_THREAD` | `t3Handoff` for app/dashboard replies; the optional WhatsApp bridge uses the CLI by default or the explicitly configured [local MCP transport](whatsapp-mcp.md) | Operator configures the existing conversation. Inbound MCP calls use `mode: queue` and a stable retry key. No reply creates a thread or follows the launch directory. |
| `agent`, `me`, `messaging-rules` pages | `lor context` through `src/server/memory/context.ts`, explicit page reads, each job's role instructions | LoR page API and Notebook keep versions; `src/db/seed.ts` seeds once. Unattended runs must not edit standing instructions. Changing their source is separate work. |
| `briefs/YYYY-MM-DD` | Today and the wall through LoR's stored brief, the inbox through `lor message` | Brief writes the page before delivery. This setting changes no readers or page storage. |
| `assistant_work`, task state/history | Work reservation, workers, Assistant screen and nightly sweep | Reservation/versioned begin binds one worker; finish/ask records the outcome. An interrupted reservation needs inspection, never blind replay. |
| Gmail observations and `wake_queue` | `lor mail pending`, mail runner, changes/history | Polling records arrivals; mail acknowledges only batch IDs named in a successful final reply. New arrivals remain queued. |
| Channel observations and `sync_cursor` | Inbox, history, poller, receipt checks | App replies have no retry ID. Stable external IDs with a durable observation suppress replay. Read markers and external offsets remain in the database. Attachments remain under `LOR_CHANNEL_DIR`. |

Agent child environments carry tool/home paths, locale, LoR endpoint,
`LOR_ENV_FILE` and `LOR_THREAD`. They do not inherit loaded database,
provider or other server secrets. The installed tools read their own
credential files. Destination access and tool setup must already work;
this change installs no skills or credentials.

## Offline rehearsal and recorded limits

Use an isolated checkout, a temporary home with no role files, fictional
inputs and recording substitutes for `t3`, `codex` and `lor`. Run no live
units, outbound transports or provider calls. The focused runner suite
executes the real four scripts, including headless mail, and the channel
suite calls the real server launcher and `t3Handoff`.

```sh
LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 pnpm test tests/runner.test.ts tests/channel --maxWorkers=1
```

For database checks set **both** `DATABASE_URL` and
`LOR_TEST_DATABASE_URL` to the same disposable test database, and keep
`LOR_ENV_FILE=/dev/null` and `LOR_NO_JOBS=1`. Never borrow live queues or
credentials. The test database suite truncates tables. With that isolated
environment already set:

```sh
pnpm test:db tests/db/assistantWorkspace.test.ts tests/db/channel.test.ts tests/db/work.test.ts tests/db/mail.test.ts --maxWorkers=1
pnpm typecheck
```

`assistantWorkspace.test.ts` starts fresh processes to model server/runner
restarts. It records a busy inbox, switches directories, launches one work
job and one mail run there, then restores with an empty and an absent
setting. It re-presents the recorded external ID, completed ticket and
acknowledged batch after each restart. Expected counts: seven handoffs
(five fresh app sends, one dashboard request, one external ID), one worker
and one mail run. Repeated acknowledgements remove zero additional IDs;
completed work is never reserved again. Every handoff targets the same
inbox thread, and child environments contain no unrelated credentials.

A separate crash after recorded T3 acceptance but before LoR's observation
produces two handoffs for one external ID and one durable observation.
Another replay after that receipt adds none. This existing ambiguous
window belongs to lor-wny6. Mail effects before acknowledgement are held
durably by Gmail ID (lor-doyc); see [mail recovery](mail-recovery.md) and
`tests/db/mailReplay.test.ts`. Neither is an exactly-once external delivery
guarantee, and workspace changes must not hide or reset those cases.

## Drain, verify and restore

A live switch remains the owner's decision. For that later switch:

1. Keep one set of launchers. Stop future timer triggers and let active
   oneshots finish. Do not run old and new sets together: they can reserve
   different work concurrently. Inspect work history and pending mail;
   resolve or explicitly account for running reservations and partial mail
   before declaring the queue drained. Never reset them to force a run.
2. Record the current directory setting, any process/unit overrides, inbox
   thread and current receipt/queue state. Inspect the destination's
   instructions and tool access. Do not copy standing role files there.
3. Change only `LOR_ASSISTANT_DIR`, restart the server to refresh its
   startup environment, then resume the one timer set. Replacing code
   still follows the normal deployment procedure; this item deploys none.
4. Verify a new scheduled job's physical directory, role prompt, claimed
   work version, result and mail acknowledgement. Send a fresh app reply
   once and verify its existing inbox route while busy. Check saved pages,
   brief readers, work history, offsets and read markers. Do not replay
   earlier app/dashboard requests to test continuity.
5. To restore, remove the setting or set it empty, remove any process/unit
   override that would mask it, refresh the server environment by restart,
   and resume the same timer set. Keep the old default directory available.
   Check the next launch and the same durable receipts without resetting
   work or resending messages. Do not retire either workspace as part of
   this reversible configuration change.
