# Rehearse Note recovery without the installed app

This APK is for the fictional, disposable rehearsal in `lor-nkfp`. It is
not a launcher, assistant, collector or production app. It starts without
an address and accepts only an explicit HTTP numeric loopback address with
an unprivileged port, without credentials. Its identity is
`com.spadaval.lor.noterehearsal`, including its separate task affinity and
private storage. No Home, receiver, service or provider is registered.
The ordinary debug and release builds keep their current identities and
configuration. There is no fault injection in any APK.

Build on the designated host, one build at a time. Always use a fresh
private output directory outside the checkout:

```sh
umask 077
out=$(mktemp -d)
android/mac-build.sh "$PWD" "$out" :app:assembleNoteRehearsal \
  :app:testDebugUnitTest :app:testReleaseUnitTest :homecore:allTests \
  :app:processReleaseMainManifest
python3 android/check-note-rehearsal.py "$out"
```

The Mac script uses the documented boat fallback only if SSH is unavailable.
Both scripts return `outputs/apk/noteRehearsal/app-noteRehearsal.apk`, unit
test results and merged manifests. They continue returning the ordinary
debug APK when that task was requested. Test the isolated settings with a
separate fresh build output:

```sh
out=$(mktemp -d)
android/mac-build.sh "$PWD" "$out" :app:testNoteRehearsalUnitTest \
  --tests com.spadaval.lor.quicksend.NoteIsolationTest
```

The second command creates a new `out` as well.

The later operator supplies a loopback proxy that counts `/device/notes/v1`
checks and saves and controls reply delivery after the real server commits.
Forward its dedicated fixture port to the emulator's `127.0.0.1`, then
configure that address using **Note rehearsal > Configure fixture**.
Keep the fixture server's jobs and boot disabled, its operator env disabled,
and HOME and SQL fixture private. Never forward a live service port.
Use the T3 Code device tools (`device_list`, `device_open`, then its bound
`agent-device` command) for opening the app, entering text, tapping and
observing the screen. The implementation item performs no device actions.

Start **Open Quick Capture**, select **Note**, type `Fictional original A`,
and tap **Save note**. Withhold the first save reply after the SQL commit.
Type `Fictional newer B` into **Note draft** while the request is pending.
Test an independent process stop/reopen and a fold separately. Opening,
selecting Note, reconnecting and changing settings must add zero Note
requests. **Original submitted Note** must still show A and **Note draft** B.
**Check status** sends only the original operation UUID. A matching receipt
clears A and preserves B, even after the server restarts or the inbox changes.
An explicit retry at the same server instance uses the exact frozen request.
A new Save after confirmation mints a new UUID, even with identical words.

Also withhold before server acceptance, restart the server and check again.
Missing evidence requires **I reviewed the inbox**, then **Retry after inbox review**. A changed inbox UUID blocks the retry. Old servers,
redirects, generic success and altered receipts must preserve the submission
and never call `/device/capture`. Task, legacy HTTP Ask and direct T3 Ask keep
their existing contracts. Changing the configured address or device label
must block even a check until the original identity is restored.

Incoming text is offered by **Use incoming text**. Switching
modes never copies Task/Ask text into Note storage. Pending Note work must
not disable Task/Ask. Removing the phone's submission copy requires two
actions and warns that it cannot undo a server save.

The versioned inputs are the common digest vectors, `NotesTest`,
`NoteProtocolTest`, `NoteFileTest` and `SheetStateTest`. The app stores only
its Note record at `no_backup/quick-capture-note.json`: draft plus edit
generation, frozen operation/text/device/origin, checked inbox/process IDs,
send-possible marker and validated receipt. No credentials or Task/Ask text
enter that record. The operator can inspect this fictional record through
the test package's private-storage tooling, and compare the same UUID and
digest with SQL and proxy calls. Keep APK paths, hashes, recordings and
fixture paths in the private handoff rather than committing them.
