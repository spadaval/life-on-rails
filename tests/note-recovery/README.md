# Recover a Note without appending it twice

Run this with a fictional inbox. Keep the ordinary phone app, live
server, actual account, notifications and assistant out of the test.
For a real uncertain submission use the [recovery instructions](../../docs/phone-note-capture.md)
instead. A missing receipt on a restored server cannot prove the Note
was never accepted.

## Repeat the server checks

Use a checkout with its normal dependencies, the Git object for
`26041532c368b731877f6e4008e81fc8bae6e324`, Node 22, PostgreSQL 18
and Git. Run as an unprivileged user on Linux. Set `LOR_NOTE_NODE_BIN`
to the absolute directory containing the Node executable.

```sh
export LOR_NOTE_NODE_BIN="$(dirname "$(command -v node)")"
bash tests/note-capture/run.sh all
bash tests/note-recovery/trial.sh self-test
```

The first command with `run.sh` covers concurrency, amendments,
different text under the same ID, the legacy duplicate and unaffected
capture paths. The second script starts its own temporary Unix-socket
cluster, installs the migrations and both fictional page writers, then
launches one router process at a time. It uses the registered device
POST handler from the old source archive and then the current tree.
It checks the old lockfile and package manifest against the checkout
before sharing dependencies.

The proxy accepts only the fixture POST at `/device/notes/v1`. The
child calls the Tailscale access gate with a synthetic identity and
also checks that an absent identity is refused. It uses the real
route, SQL transaction, backup command and offline restore. No actual
Tailscale or Cloudflare sign-in, production listener, boot job, timer
dispatch or browser runs here. Self-test uses a scripted HTTP driver.
Only device mode exercises the editor, local storage and Android HTTP.

## Repeat with the separate Android package

1. Follow [the isolated build instructions](../../android/NOTE_REHEARSAL.md).
   Verify the exported manifests and APK before installing. Use a fresh
   output directory. Both builders export the current manifests under
   `merged_manifests`. Files left under `intermediates` by an older
   export cannot supply missing evidence.
2. Use a disposable Android emulator on the Mac. Verify that
   `com.spadaval.lor.noterehearsal` is absent. Install only the verified
   rehearsal APK. Use the device panel's bound command for opening,
   input, inspection, closing and reopening. Never replace the normal app.
3. Use a dedicated loopback TCP forward from the emulator host's port
   42869 to the test host's `127.0.0.1:42869`. For example, from the
   test host use `ssh -NT -o ExitOnForwardFailure=yes -R 127.0.0.1:42869:127.0.0.1:42869 mac`.
   On the emulator host map **both** emulator ports to that one proxy.
   Specify the selected emulator serial. If either port is occupied,
   leave the other forwarding rules alone.

   ```sh
   adb -s "$serial" reverse --no-rebind tcp:42869 tcp:42869
   adb -s "$serial" reverse --no-rebind tcp:42870 tcp:42869
   ```

4. On the test host run `bash tests/note-recovery/trial.sh device`.
   Configure the fixture with `http://127.0.0.1:42869`. Choose **Open
   Quick Capture**, then **Note**. Follow each prompt in order. Enter
   its word in the terminal only after checking the screen and the proxy
   output. A traffic mismatch aborts. Also abort on any unexpected
   editor state. The terminal cannot inspect the screen.
5. After the run remove only the two reverse rules made for this
   experiment with `adb -s "$serial" reverse --remove tcp:42870` and
   the corresponding command for 42869. End the dedicated SSH forward
   and remove the test installation you created. The script stops its
   cluster and removes its temporary storage on exit.

## What to look for

| Phone requests | Action and expected evidence |
| --- | --- |
| 1 | Save `Ferry radio`. Only a check reaches the old router. Its 404 leaves the submission in place. The harness separately sends a full old-router save and verifies no rows changed. |
| 2–3 | Retry after the upgrade. The first save commits version 2. The proxy discards the reply. Replace the draft with `Signal buoy` in the open sheet. |
| 4–7 | Check three times. Generic success, a different digest and a different receipt inbox must each leave both texts visible. Retry once. A real receipt clears the first submission, keeps the draft and sends no new save. |
| 8–11 | Save `Signal buoy`. A deferred trigger observes the updated inbox and inserted receipt, then aborts their transaction. A sequence records one trigger visit. Retry against a changed inbox UUID and check against a redirect. Neither may cause an extra request. |
| 12–15 | Check after restart, review the unchanged inbox and tap **I reviewed the inbox**. Check again after another restart. The old confirmation must disappear. Review again and explicitly retry. The checked process ID changes. The frozen submission and operation ID stay the same. Only version 3 is added. |
| 16–17 | Save `Ferry radio` again. A fresh ID accepts identical words at version 4. Wait for the proxy's hold after commit. Type `Later draft` while sending. Stop the test app process with the bound close command. The proxy sends only whitespace until disconnection, never a receipt. |
| Still 17 | Reopen the app and select Note. Check both texts. Cancel the sheet, configure port 42870, reopen Note and try both Retry and Check status. Both should ask for the original address without any traffic. Restore port 42869 and reopen Note. |
| 18 | Check on the earlier restore. Expect inbox review, both texts and no automatic save. Do not approve a resend. |
| 19 | Check on the later restore. Expect **Note saved**, no pending submission, and `Later draft` still editable. |

Both backups come from the scheduled command invoked directly while
the test router is stopped. Before restoring, the script closes the
source, moves its vault away and disables connections to its database.
Each set gets a separate empty database and a new vault. Compare every
table, excluding just the repository locations and the topic database
identity that the installer must rebind. The older set has two receipts,
the later one has three. In separate direct route probes, the last
frozen request must refuse against the older copy and return exactly the
original receipt against the later one. Neither probe may edit a row.

Expected totals are 15 checks, four save attempts, three distinct
operations, three commits and four versions including the initial inbox.
Direct route probes are outside those phone counts. The SQL and proxy
checks cannot establish what was visible to the owner. Record screen
observations, process stop and restart, taps and any lost drafts separately.
