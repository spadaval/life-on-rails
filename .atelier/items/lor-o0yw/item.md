---
schema: atelier.item
schema_version: 3
id: lor-o0yw
title: Recover the same submitted Note when Quick Capture reopens and keep newer typing
status: changes_requested
mission: lor-7oif
labels: []
priority: medium
blocked_by:
- lor-i1a0
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A68bc97ea-04db-4871-b0b2-b3b4a6b3d975
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T09:19:22.494Z
---

## Goal

A phone user can distinguish the original submission from later text
and recover it after the app stops. Retrying cannot append twice or
silently change who receives the Note.

## Ready for review

- [x] Use the published protocol, access gate and common digest vectors.
  Validate limits, device and settings before freezing. Only a matching
  receipt can clear a submission, even if instance_id changed. With missing
  evidence on a new instance require explicit review. Block changed origin,
  label or inbox, redirects and older servers. Never fall back.
- [x] Retry in the still-open sheet after a dropped response. Verify the
  same bytes and UUID, including when the user changed and undid the text.
  Test a fold, new sheet, failed durable commit, late callback and
  interruption at every storage and send boundary. Reopening alone cannot
  contact the Note endpoint.
- [x] Exercise the sheet with a separate Note draft and sending state.
  Verify accessible recovery actions, private storage and safe errors. Test
  shared text, mode changes, Task and Ask during a pending Note and a later
  intentional Note. Run Android and shared UI tests on the designated build
  host.
- [x] Provide an isolated test APK for lor-nkfp. Verify its merged
  manifest, unique ID, loopback-only configuration, absence of Home and
  boot registration and disabled collectors. Check the release
  configuration stays unchanged.

## Scope

Own the [phone recovery flow](../../missions/lor-7oif/decisions.md#preserve-the-submission-and-the-editor).
Preserve today's capture entry points. Do not touch the sensor queue,
credential setup or real devices. Keep fictional test settings out of
production builds.


## Report

Quick Capture keeps the frozen submitted Note and the current Note draft in
separate private durable state. Every edit advances its generation, including
change-and-undo. A save checkpoints the operation before checking and the
checked destination before sending. Matching receipts are checkpointed before
clearing a submission. Later typing survives a completion, another sheet or
process recreation. Recovery, restart review and retirement are explicit
sheet actions. Address, device or inbox changes cannot redirect a retry.
Note never uses the legacy capture route. Task and Ask retain their owners,
entry points and independent sending state. Incoming text requires a choice.

The `noteRehearsal` build starts unconfigured, accepts only numeric loopback
fixture addresses without credentials, and uses a separate package and task
affinity. Its merged manifest contains only Internet permission, its two
activities and no Home, receiver, service or provider. Startup collection
and T3 holds are disabled in this build. Release settings and registration
retain their existing behavior. Both build scripts export the isolated APK
and merged manifests, and transfer the canonical digest vectors.

Validation:

- On the Mac through `android/mac-build.sh`: `:app:assembleNoteRehearsal`,
  `:app:testDebugUnitTest`, `:app:testReleaseUnitTest`, `:homecore:allTests`
  and `:app:processReleaseMainManifest`. The isolated settings test also
  passes through `:app:testNoteRehearsalUnitTest --tests
  com.spadaval.lor.quicksend.NoteIsolationTest`.
- `NotesTest` covers dropped replies, stable request bytes and UUIDs,
  changed-and-undone drafts, reopen without requests, failed commits and
  interruption after each durable boundary, late completion, changed
  settings/inboxes, restart review and later intentional Notes.
  `NoteFileTest` checks the real private atomic file and an unfinished write.
  Protocol tests consume the published Unicode vectors and reject generic,
  altered and redirected replies. Shared sheet tests cover field and busy
  state separation. Test JVMs use private HOME and no operator LoR env.
- `python3 android/check-note-rehearsal.py <private-build-output>` passes
  against isolated and release merged manifests. Both build scripts pass
  `bash -n`; the Mac exported the APK. The boat export change is checked
  statically; no fallback build was needed.
- `LOR_NOTE_NODE_BIN=<approved Node bin> bash tests/note-capture/run.sh all`
  passes TypeScript and 110 tests in fresh private fixtures with jobs, boot
  and operator env disabled. `legacy` passes again after the final narrow
  source-assertion update. The real legacy duplicate and Task/Ask contracts
  remain intact. `git diff --check` passes.

The operator commands and fictional inputs are in `android/NOTE_REHEARSAL.md`.
APK location and SHA-256 are supplied privately, outside the repository.
No device was used. Actual stop/reopen, proxy fault delivery and matched
restore remain the separate `lor-nkfp` rehearsal. No live data, services,
settings, credentials, backup, publisher, merge or push were touched.

### Verification after review

`ead77c89` fixes [the four review findings](reviews/1-r5r4.md).
The SDK records `InputStream.readNBytes` as API 33. The minimum is 31.
The APK disassembly previously called that method directly. The new
`NoteHttp` calls `readNoteReply`, which uses `InputStream.read(byte[], int, int)`.
A fragmented response can fill all 16,384 bytes. The first excess byte
stops the read. No Android 12 device was used.

Each restart review belongs to a single status check. Checking again
clears the confirmation and a callback for the previous check cannot
send anything. The test crosses two server restarts, refuses the stale
callback, then verifies the new instance, original operation, inbox,
text, device and accepted receipt on the reviewed retry.

Both exporters now clear the merged manifests on the build host and at
the output destination. The Mac commands above produced 191 debug, 191
release, 357 shared Android, 355 Wasm and one isolated settings test,
all passing. The manifest checker passed. After the full build, a
second run of the isolated task exported only its own manifest and
removed a stale output sentinel. The boat script passed syntax inspection.
The same server command passed typechecking and all 110 checks.

### Responses

- 1-r5r4.1: fixed in ead77c89de0b1ddf294748c00d08f13681c3c2f0
