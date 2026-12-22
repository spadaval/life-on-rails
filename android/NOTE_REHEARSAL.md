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

The server half of this rehearsal, with its loopback ports, exact fictional words and
all 19 requests, was removed with the page writers it was built on. It is in Git at
`18c1ffd0:tests/note-recovery/README.md`.
Check the counts independently of the Android screen. Only a matching
receipt can resolve the submitted attempt. The phone should retain
newer typing through a refused check, sheet dismissal or process stop.
Changing the configured origin or device label blocks contact until
the original identity is restored.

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
