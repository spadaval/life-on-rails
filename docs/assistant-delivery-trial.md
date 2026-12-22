# Check delivery through a lost response and a restart

Count the calls made to a separate recording command. A message can reach
that command even when no observation commits. An empty inbox alone cannot
prove that Send failed.

These tests use fictional data and the compiled app. They run the service,
browser and database in a private network namespace. Only the phone modes
open a host listener. It binds to loopback and forwards to a single scripted
endpoint through a Unix socket. The receiver accepts only the fixture
destination and ferry questions. No real account or device credentials
belong in a trial.

## Prepare the releases

Use the [installed release prerequisites](installed-page-release.md#repeat-the-exercise)
and select the system PostgreSQL 18 binaries and a Node 22 binary on PATH.
The tests also need Python 3, GNU tools, Chrome and Bubblewrap on Linux.
Run as a normal user. Build on the build host and supply its extracted
`dist/` in a clean tree with matching source and frozen dependencies.
Record the source revision and the archive digest before unpacking.
Use a short private temporary directory. Each invocation prints the
directory containing the PG log, test log, screenshots and receiver files.
Remove only those generated directories when finished.

Run the following from the project root.

```sh
bash tests/assistant-delivery/run.sh web
bash tests/assistant-delivery/run.sh versions "$previous"
```

For `versions`, set `previous` to a second clean source directory with
its own matching `dist/` built at `b6d759c61d9276ee4718acdf1f31cff68c82a982`.
That revision predates these submissions. The runner compares lockfiles
and migrations before sharing the current installed dependencies.

## Read the counts

Each case starts from a fresh cluster with 22 migrations. A request file
counts one command invocation. The script checks the operation, payload
and result on the wire and counts committed observations and attempts in
SQL. Attempts include unresolved holds. The observation and attempt columns
here count version 1 only.

| Case | Receiver calls | Observations | Attempts | Checks |
| --- | ---: | ---: | ---: | --- |
| outage | 6 | 6 | 6 | Each of the three composers keeps its submission through a failed refresh. Check recovers without a send, then a deliberate repeat sends once. |
| controls | 3 | 3 | 3 | Dismiss cannot send. Search refreshes on success. A linked day crossing midnight keeps Check. |
| delayed | 7 | 7 | 7 | Late acceptance preserves an edit. Removed quotes warn. Contradictory replies keep Check. |
| unavailable | 9 | 6 | 9 | A preflight refusal can be retried. A recording failure after receiver success stays unresolved. A separate deliberate send succeeds. |
| versions | 3 | 0 | 0 | The old server receives no commands from new clients. Three older clients each create one legacy observation on the new server. |

The checks use a real process stop after commit and a dropped reply, a
clock change across midnight, a 50-message quote falling out of the inbox,
and a failing SQL trigger after handoff. The trigger belongs only to the
disposable cluster. The earlier server can return 500 on Today and 400
on the app endpoint. Neither counts as acceptance.

## Run a disposable Android inbox

Use a disposable emulator. The trial has its own application ID, a fixed
loopback address and no HOME entry. Its only permission is Internet. The
overlay uses the committed Assistant panel, controller and HTTP transport.
There are no changes to the installed launcher or to Quick Capture.

```sh
bash tests/assistant-delivery/apk.sh current HEAD prepare
bash tests/assistant-delivery/apk.sh current HEAD build
bash tests/assistant-delivery/apk.sh previous b6d759c61d9276ee4718acdf1f31cff68c82a982 build
```

`prepare` exports the public Android sources, overlays the test activity
in that copy and checks the list of files to transfer. It sorts paths by
byte so the checksums agree across locales. `build` does the same and
calls the [Android build helper](../android/boat-build.sh).
Compare the exported `inputs.sha256` to the prepared manifest. The
[manifest check](../tests/assistant-delivery/check-apk.py) verifies both
the rehearsal and release manifests. Use the printed rehearsal APK only.
Keep both rehearsal packages off personal phones.

Run one server mode at a time. Wait for **Loopback bridge ready** before
opening the corresponding package. Forward TCP port 42875 from the
emulator to host loopback on the same port, without replacing an existing
mapping. For each case start with a fresh install. Set `case_dir` to the
printed directory followed by the mode, for example
`case_dir="$root/phone"`. Watch `activity.jsonl` in that directory.

### Current app and server

Run `bash tests/assistant-delivery/run.sh phone` and open
`com.spadaval.lor.inboxtrial`.

The receiver checks the wire requests separately from the visible
composer. For the current phone run, pipe a fresh, full text snapshot
from the emulator into [screen.py](../tests/assistant-delivery/screen.py)
at each of the five named steps. For example, with the trial already
open in the selected agent-device session, use the following helper.

```sh
record_inbox_screen() {
  agent-device snapshot --force-full |
    python3 -ISB tests/assistant-delivery/screen.py "$case_dir" "$1"
}
```

Use the English text snapshot format that includes the application
title, selection, fields and enabled buttons. The helper saves the
step name only. The test rejects missing or out-of-order steps.
Keep the emulator pointed at the fictional inbox throughout.

1. Reply to **Original ferry timetable** with **Ferry arrival**. Tap Send
   once. The fixture fills the other 49 slots before sending. The
   command succeeds, the process stops and the response ends early.
2. Refresh while the server is down. Wait for `read-offline` and the
   stale banner. Run `record_inbox_screen down` to verify the draft,
   Check and the original quote. That observation releases the restart.
   Wait for `server-restarted`, then Refresh. The visible 50 messages
   now exclude the quote. Switch to Queue and back to Inbox. Run
   `record_inbox_screen evicted`. Tap Check once. Expect an accepted
   message and an empty composer. The call count stays at one.
3. Send **Ferry arrival** again without a quote. This deliberate repeat
   creates the second observation. Send the same words a third time.
   Recording now fails after the receiver succeeds. Tap Check once.
   Look for three calls, two observations and three attempt records.
4. Choose **Start over…**. Check both choices. **Keep checking** returns
   to Check. **Start over, keep words** leaves an editable draft with a
   duplicate warning. The call count stays at three.
5. Prepare two edits and the next two snapshot commands before tapping
   Send. The server waits up to 17 seconds from `pause-for-newer-edit`
   for these observations, within the phone's 20-second read timeout.
   While Sending is visible, change the text to **Ferry later** and
   run `record_inbox_screen edited`. Change it back to **Ferry arrival**
   and run `record_inbox_screen retyped`. This releases the late reply.
6. After the subsequent `read`, run `record_inbox_screen retained`.
   The newer draft and duplicate warning must still be visible, with
   Send enabled. Expect four calls, three observations and four attempts.

### Earlier versions

- Run `bash tests/assistant-delivery/run.sh old-server "$previous"`.
  Use the current package. Send **Ferry arrival** without a quote and
  tap Check once. Both actions return 400. Expect the words and Check
  to remain, with zero receiver calls.
- Run `bash tests/assistant-delivery/run.sh old-app`. Use the previous
  package, `com.spadaval.lor.inboxbefore`. Reply once to the original
  message with **Ferry arrival**. Expect a second message and one
  receiver call with no versioned attempt. The old app shows only the
  text. The fixture checks the quote against the stored observation.

Finish each case with `touch "$case_dir/finish"` after the final read.
Require a zero exit and the final `checked` event. To abandon a trial,
create `abort` instead. Uninstall the trial package, remove the test port
forward and stop any tunnel started for the test. Never point a normal
phone at the fixture.

## Recovery and rollback

Run the [matched backup exercise](installed-page-release.md#check-a-message-after-restoring-an-older-backup)
as well. Keep writers stopped during a real restore. An older snapshot
can lack a hold even though the receiver already has the message. Compare
uncertain attempts with the original inbox before permitting new sends.
Never replay a stored submit. Check can report uncertainty without
dispatching. There is no automatic resend.

Install the server before updating clients. An older server cannot confirm
a versioned submission. Return to the matching server to check from the
same tab or process. Rolling back a client, restarting the phone app,
reloading a page or leaving the composer can lose the submission ID.
An earlier client can still send a legacy message with no retry identity.
See [the delivery contract](assistant-submissions.md#durable-evidence-and-limits)
for the distinction between acceptance and the assistant's later work.
