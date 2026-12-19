# Moving the assistant without losing a request

## Where do new sessions start?

Use the server's `LOR_ASSISTANT_DIR`. The four timers do not load the
server env file. Four shell defaults would still miss that setting and
loading the whole file would pass unrelated credentials to child processes.
Read just the setting as data, respecting the process override, configured
env file and existing default in that order. Reject an unusable override
before reserving work. The server launch helper needs the same boundaries
even though no current call site uses it.

Opening a folder must never select the assistant role. Select it in new
launch prompts and follow the current agent page. The worker's versioned
`lor work begin` still comes first. A refused worker stops there.

## What survives an interruption?

Keep inbox replies on `LOR_CHANNEL_THREAD`. An accepted message in a busy
thread is already queued. Do not start another thread to handle it.
Completed work and mail acknowledgements live in LoR. Treat an interrupted
reservation as a reason to inspect its state, never to replay blindly.

At cc6b5108 the seven runner tests passed. In a disposable PostgreSQL
cluster, terminating the process after the simulated inbox accepted a
message but before `receive` recorded it produced two acceptances on
restart and only one observation. A further replay after the record was
durable produced none. Changing directories cannot fix this gap.
A duplicate on the same thread can still have effects. Track this separately
in lor-wny6 (filed on backlog/inbox-acceptance) and retain lor-doyc for a mail run that acted before it died.

## When is it safe to switch?

Rehearse a single stopped set of old launchers, a drained queue and
restoration with no replay. Running two sets can process different tickets
at the same time. A new launch directory and a new source of instructions
are separate decisions. A live switch needs the owner's direction and
evidence of continuity through the outstanding delivery cases.

## How do the launchers agree?

An explicitly empty setting restores the old default. An absent process
key allows the file setting to apply. An absent default env file uses the
existing default. Report an unreadable or broken explicit configuration.
Treat the chosen path literally. Require an accessible absolute directory,
including spaces, with no shell expansion. Resolve directory symlinks to
the same physical destination. Never silently fall back on a bad value.
Validate at launch so a missing folder cannot take the inbox server down.

A mail run checks the setting before the no-mail exit. A work run checks
it before reservation. Empty or refused reservations start no worker.
A refused claim after launch is different. The worker must stop before
doing the assignment. The server and timer child environments must keep
unrelated credentials out of the launched processes.

A completed channel event with a stable external ID, completed work ticket
and acknowledged mail batch should stay settled after restart. Dashboard
and app replies have no retry key. Test their route, send each once and
never replay them as part of a directory switch.
