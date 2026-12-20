---
schema: atelier.item
schema_version: 3
id: lor-nkfp
title: Prove one saved inbox entry across phone death, a server restart and an offline restore
status: in_review
mission: lor-7oif
labels: []
priority: medium
blocked_by:
- lor-o0yw
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T09:19:45.364Z
---

## Goal

Prove an actual phone client can recover a committed Note after losing
its response. A second intentional Note must still land separately.
Verify what the backup and older builds can recover.

## Ready for review

- [x] Run the isolated test APK through a test-only loopback proxy. Drop a
  committed reply with the sheet still open, then retry. Repeat with
  process loss. Count calls, operation IDs and appends, preserving later
  drafts. Verify no automatic send, the original receipt after restart and
  a distinct second save.
- [x] Restore a matched set offline and resolve the original acceptance.
  Compare operational rows. Repeat from an earlier set with missing
  evidence. Prove an actual pre-change router rejects this protocol without
  writing anything. Keep the source service offline during restore.
- [x] Provide repeatable instructions and evidence for all success
  criteria. Distinguish device, browser, mocked transport, server and
  database checks. Report the old-client and physical-device limits.

## Scope

Own the [cross-process verification](../../missions/lor-7oif/decisions.md#verification-spans-the-two-processes)
and recovery instructions. Use the separate test package
and isolated storage. No personal settings,
notification delivery or in-place downgrade. Leave the emulator's
existing accounts and apps untouched.

## Report

The same phone submission survived a lost reply in the open sheet and
another submission survived a process stop. Checking the last submission
against the older restore required review. Checking it against the newer
restore recovered its original receipt. Both checks kept the later draft.

### Inputs and commands

Use [the rehearsal](../../../tests/note-recovery/README.md) from
`3527cac6`. It lists the emulator controls, SQL setup and every check.
The Android and server sources match `8152d0d3`. The APK used the
[reviewed client](../lor-o0yw/item.md#report) at `ead77c89`. The old
router came from `26041532`. All input was fictional.

- `bash tests/note-capture/run.sh all` passed TypeScript and 110 tests,
  including the concurrent and amended cases in the [server report](../lor-i1a0/item.md#report).
- `bash tests/note-recovery/trial.sh self-test` and
  `bash tests/note-recovery/trial.sh device` returned the same counts.
  The first used a scripted HTTP client. The second used the actual
  isolated APK on an API 35 emulator on the Mac. Both used the registered
  device handlers on real PostgreSQL 18 with a synthetic login header.
- Shell and Node syntax checks and `git diff --check` passed.
  The [fallback build finding](../lor-o0yw/reviews/2-7gap.md) reproduced
  with old nested manifests alone. I ran the fallback staging commands
  locally with real Mac build outputs. The current pair passed. Omitting
  the current release or leaving only an old pair failed. No fallback
  Gradle build ran.

### What crossed the wire

The full run made 19 requests to the Note endpoint. Fifteen were checks.
Four were saves for three UUIDs. One transaction failed after inserting a
receipt but before commit. The deferred trigger recorded one visit and
the entire previous snapshot remained intact. The three commits produced
versions 2, 3 and 4 with three matching receipts. Versions 2 and 4 added
identical text deliberately. No legacy append occurred.

- The old check and a separate full old-router save both returned 404.
  The submission survived the upgrade. After the first commit the proxy
  dropped the response. A generic 200, an altered digest and a receipt
  for another inbox each left both texts in place. Retry in the open
  sheet cleared only the accepted submission.
- After the rolled-back save, a changed inbox blocked resending and a
  redirect was not followed. A fresh check after a second server restart
  cleared the earlier confirmation. Review and explicit retry kept the
  original UUID, inbox, device and words.
- With the third acceptance withheld, I typed a later draft and stopped
  the package. The connection closed before a receipt reached the app.
  The emulator recorded a kill and a new process ID. Opening Note showed
  both texts. Two dismissals, changing the configured port, trying Retry
  and Check at the changed address, then restoring the address added
  zero requests. Both ports reached the same counting proxy.
- The first device run started from a fresh installation. The expanded
  run began in its already configured Note sheet. From that point I
  counted 29 button or mode taps and six field replacements, including
  the two changes of address. This excludes process control and terminal
  confirmations. Zero drafts were lost. The final field still contained
  `Later draft`.

### Restore and limits

With the source SQL closed to connections and the source vault moved
away, both sets restored into new locations. All 37 tables matched at
their own capture points after accounting for the installation locators.
The older set had two receipts. A separate direct save with the stale
process ID refused. The later set returned the exact third receipt to
the phone and to a direct replay. No restore probe appended anything.

The [phone tests](../../../android/app/src/test/java/com/spadaval/lor/quicksend/NotesTest.kt)
inject storage failures before and after local saves. The actual process
stop was after server commit and before receipt delivery. No physical
fold, browser, real identity proxy, production timer, real assistant or
lost phone was exercised. The [legacy checks](../../../tests/remaining-wiki/capture-recovery.trial.ts)
retain the Task and HTTP Ask contracts. Direct Ask remains with T3.
Older clients can still duplicate. Reconcile them manually as described
in [the protocol](../../../docs/phone-note-capture.md). The test package,
forwards and database fixtures were removed.
