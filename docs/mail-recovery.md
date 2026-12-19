# Recover mail without sending the same reminder twice

A mail run can write a message or flag and die before its final `handled:`
reply. The next timer tick holds that Gmail ID instead of repeating its
effects. Other arrivals continue normally. The next timer run posts one
recovery notice per hold to the app and names the held ID in its journal.
The runner uses `flock` to keep two invocations from running together
under the same home directory. A busy timer exits before inspecting mail.

`lor mail pending` lists runnable mail in `messages` and `observation_ids`.
Its `recovery` list includes each held Gmail ID, its observation ID and
effect history: the writing thread, operation, timestamp, state and, when
available, the resulting message or task ID. Recovery is visible even when
`due` is false. Listing mail never posts a notice or acknowledges it. A
healthy run can have an effect in that list until its final acknowledgement.
The timer calls `lor mail notify-held` before starting the next model,
while it holds the lock.

1. Confirm the earlier run has stopped. Find its `run codex:… session …`
   entry in `journalctl --user -u assistant-mail`. The effect's `thread`
   matches that run ID. Inspect the session, the inbox and flagged task.
2. For a WhatsApp effect marked `uncertain`, inspect the actual recipient
   conversation. The service may have accepted the send even though LoR
   never received or stored its answer. A multi-part message may have sent
   only some parts. The transport offers no idempotency key or delivery
   lookup; a missing local message record proves nothing about delivery.
3. If the arrival is fully dealt with, acknowledge its observation ID:

   ```sh
   lor mail done <observation_id>
   ```

   This removes only that arrival. New mail in the same Gmail thread stays
   queued. Repeating the acknowledgement removes nothing more.
4. If work remains, complete only the missing action manually and then
   acknowledge. If inspecting the stopped run establishes that automatic
   replay is safe, release the hold explicitly:

   ```sh
   lor mail retry <observation_id> --note "Inspected stopped run; explain why replay is safe"
   ```

   This permits another automatic attempt. It retains the earlier receipts
   and records who released them and why. It does not undo any message or
   flag. Do not release an uncertain send merely because the timer failed.

The runner registers its batch before launching the model. Its API writes
require `--mail <gmail_id>` on `lor message`, `lor task flag` and
`lor intent create`, so forgetting the prompt's provenance instruction
refuses the write. Use separate commands for distinct Gmail IDs. A run
which made no effect remains retryable. Local write failures roll back
their receipt; a WhatsApp preflight failure before sending creates none.
The original run can make multiple effects for one ID, but after an
uncertain send even that run must stop and inspect.

The server refuses retry and acknowledgement from a registered mail
session. Even if the final reply names an uncertain delivery, the runner's
acknowledgement leaves its ID in `held` and removes only the other handled
arrivals. Only a separate operator session should clear it after inspection.
Thread IDs signal which workflow made a request. They are supplied by the
caller and do not authenticate a separate user. Keep the agent token private.

Only LoR message/task paths with mail provenance are covered. Commands
outside those paths, such as an agent sending mail directly with another
tool, have no such receipt. Historical effects from before this safeguard
also have none. This is a durable replay hold, not an exactly-once external
delivery guarantee. Keep the existing live agent page unchanged.

For offline regression checks, set `DATABASE_URL` and
`LOR_TEST_DATABASE_URL` to the same disposable test database, its socket in
`PGHOST`, `LOR_ENV_FILE=/dev/null` and `LOR_NO_JOBS=1`. Then run:

```sh
pnpm test:db tests/db/mailReplay.test.ts tests/db/mail.test.ts tests/db/channel.test.ts tests/db/assistantWorkspace.test.ts
pnpm test tests/runner.test.ts tests/lor-cli.test.ts
pnpm typecheck
```

The fixtures use fictional data and disable real outbound delivery. They
run the real CLI, API, mail scripts and WhatsApp transport code. A fake
transport accepts every request afresh and then loses the reply or kills
the server process, without granting stronger semantics than WhatsApp.
