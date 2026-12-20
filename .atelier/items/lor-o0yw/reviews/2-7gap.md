---
schema: atelier.review
schema_version: 3
round: 2
commit: 557949cc8e6547f58b5172d085426e8274e934e6
reviewers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A0048a099-b69c-4c47-a5c4-648e10c17c66
model: null
verdict: approve
created_at: 2026-12-20T10:35:28.186Z
---

## Summary

Reviewed `main...557949cc8e6547f58b5172d085426e8274e934e6` (and the round 1 to round 2 delta `b35c81a4...557949cc`) independently against `.atelier/missions/lor-7oif/decisions.md`, `.atelier/items/lor-o0yw/item.md`, `.atelier/items/lor-o0yw/reviews/1-r5r4.md`, `docs/phone-note-capture.md`, `android/NOTE_REHEARSAL.md`, `tests/note-capture/digest-vectors.json`, `src/server/noteProtocol.ts`, and `src/server/noteCapture.ts`.

What was checked and how:
- Code audit of all changed files, verifying round 1 fixes in `ead77c89` and the full phone recovery and isolation contract across `NoteProtocol.kt`, `NoteStore.kt`, `Notes.kt`, `QuickSend.kt`, `QuickSendActivity.kt`, `NoteUi.kt`, `SheetState.kt`, `SheetView.kt`, `LabHome.kt`, `LabPanels.kt`, `LorApp.kt`, `Prefs.kt`, `ServerSettings.kt`, `android/app/build.gradle.kts`, `android/app/src/noteRehearsal/*`, `android/check-note-rehearsal.py`, `android/mac-build.sh`, `android/boat-build.sh`, and tests.
- Confirmed the round 1 fix in `NoteProtocol.kt`: `readNoteReply(InputStream)` uses `InputStream.read(byte[], int, int)` up to the 16,384-byte limit and stops on the first excess byte, covered by `NoteProtocolTest.fragmentedRepliesStopAtTheFirstByteAboveTheLimit`. Inspected the built `app-noteRehearsal.apk` DEX bytecode via `apkanalyzer`: `NoteProtocolKt` invokes `InputStream.read([BII)`, `readNBytes` is absent from the APK, and all framework/Java calls across the new `quicksend` classes are within `minSdk = 31`.
- Confirmed the other round 1 improvements: `NoteReview` binds restart-review confirmation to a single status check (`Notes.reviewedRetry` rejects stale callbacks by identity, `SheetView.kt` keys `reviewing` on `(ui.opened, review)`, and `NotesTest` verifies two restarts plus every wire field of the reviewed retry); `android/mac-build.sh` clears `merged_manifests` on both host and output directory (confirmed by the second Mac run exporting only the `noteRehearsal` manifest).
- Independently executed on the designated Mac build host via `android/mac-build.sh` to fresh private output directories (one at a time):
  - `:app:assembleNoteRehearsal :app:testDebugUnitTest :app:testReleaseUnitTest :homecore:allTests :app:processReleaseMainManifest` — passed (191 debug, 191 release, 357 shared Android, 355 Wasm tests; 0 failures/errors/skips).
  - `python3 android/check-note-rehearsal.py "$OUT"` — passed against both isolated and release merged manifests, and `apkanalyzer manifest print` on `app-noteRehearsal.apk` independently confirmed `package="com.spadaval.lor.noterehearsal"`, `minSdkVersion="31"`, `allowBackup="false"`, only `android.permission.INTERNET`, only `NoteRehearsalActivity` and non-exported `QuickSendActivity` with isolated task affinities, and no Home/boot/receiver/service/provider entries.
  - `:app:testNoteRehearsalUnitTest --tests com.spadaval.lor.quicksend.NoteIsolationTest` — passed (1 test, 0 failures/errors/skips) and exported only `noteRehearsal`'s merged manifest.
- Independently executed `bash tests/note-capture/run.sh all` with `LOR_NOTE_NODE_BIN` set to the approved Node 22.20.0 bin directory — passed (typecheck + 110 tests: 47 protocol/access/page-error, 11 server trials, 3 remaining-wiki trials, 49 db tests).
- Verified `bash -n android/mac-build.sh android/boat-build.sh` and `git diff --check main...557949cc8e6547f58b5172d085426e8274e934e6`.
- Residual limits: no emulator/device installation, Android 12 runtime execution, or live proxy fault-injection rehearsal was run (belongs to `lor-nkfp`), and `android/boat-build.sh` was verified statically without invoking a boat VM build.

## Finding 1: Important: InputStream.readNBytes breaks Note HTTP on supported minSdk 31–32
Recommendation: fix now
Was: 1-r5r4.1
Response: fixed in ead77c89de0b1ddf294748c00d08f13681c3c2f0
Now: fixed
Verified in `android/app/src/main/java/com/spadaval/lor/quicksend/NoteProtocol.kt`, `NoteProtocolTest`, and `apkanalyzer` DEX disassembly of `app-noteRehearsal.apk`: `readNoteReply` uses `InputStream.read(byte[], int, int)` and `readNBytes` no longer appears in the APK.

## Finding 2: Useful: boat-build.sh cleans merged_manifests instead of intermediates at the output destination
Recommendation: defer
Dropped by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2: Fixed in 3527cac6. Both builds now export to merged_manifests and the checker reads only there. A stale nested pair alone failed, as did a current export without its release manifest.

In `android/boat-build.sh`, line 49 exports merged manifests with `cp -r --parents ... intermediates/merged_manifests`, so the archive unpacks them under `$OUT/intermediates/merged_manifests`, whereas line 26 cleans `"$OUT/merged_manifests"` (matching `android/mac-build.sh`'s flat layout). On the boat VM itself line 46 does clear `intermediates/merged_manifests` before Gradle runs, and `android/NOTE_REHEARSAL.md` instructs callers to pass a fresh `$OUT` directory, so normal usage is unaffected; cleaning `"$OUT/intermediates"` (or `"$OUT/intermediates/merged_manifests"`) in line 26 would also prevent stale manifests if an output directory is ever reused with the fallback script.
