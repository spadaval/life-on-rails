---
schema: atelier.item
schema_version: 3
id: lor-kmdc
title: Recover a private Notebook draft and reconcile an uncertain save without overwriting
status: changes_requested
mission: lor-kq8r
labels: []
priority: medium
blocked_by:
- lor-f4wz
implementers:
- thread:delegated-task:command%3Amcp%3A0c1a14ee-4197-440e-961f-2908651ad747%3Adelegate-task%3A16d676cc-ff5e-464f-bd9a-170c6d560023
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T17:58:37.215Z
---

## Goal

Restore a failed Markdown draft after closing its tab. Keep the difference
between a device copy, a saved file and a Git copy visible without making
the writer choose a repository.

## Ready for review

- [x] Exercise the form and server functions in an isolated browser using synthetic data at phone and desktop widths. Save once with and once without Git. Show the normalized .md name, Notebook destination and Git outcome without a host path. Keep untrusted content inert.
- [x] After an online load, edit offline and close the tab after a completed checkpoint. Reconnect and reopen. Recover the exact name and body. No automatic create on typing, recovery or reconnect. Discard only deliberately or after confirming the matching revision.
- [x] A lost response, a different existing file and two tabs cannot erase or overwrite a draft. Verify an uncertain attempt before submitting it again. On create conflict check an exact match before offering a rename. Reconcile without another create. Keep a conflicting draft editable under a new name.
- [x] Exercise disabled recovery, denied storage, quota or write failure, key or folder change, malformed records and late completions. Retain usable input and older valid data. Make the limits clear. Check that no plaintext, key or file name enters persistent browser storage, URLs or diagnostics. Use a client-only CSRF-protected POST with private, no-store for key delivery. No key in GET or SSR. Import a non-extractable key. Never broadcast plaintext or keys. Test the lab boundary. Clear the secret in both disposable launchers and test the guard.
- [x] Document opt-in, recovery, key rotation and device limits. Run focused tests and typecheck. Record UI evidence including the disabled path. Do not relax test-server guards to enable a fixture.

## Scope

Notebook files client, isolated draft support, operating guidance and
fixtures. No general offline shell, automatic replay, remote sync or wiki
schema change.


## Report

A Notebook draft now survives closing its tab after a completed device
checkpoint. File creation and reconciliation remain explicit. The form uses
lor-f4wz's existing create/check results to distinguish the ordinary file,
its optional Git copy and the local draft. A lost reply and an identical
create conflict reconcile without another create. Different text requires
a new name and leaves both the existing file and draft intact.

Code: `58cabc53e283020b6319261baa0a8d71c9630e87`.

Recovery is independently opt-in through `LOR_NOTEBOOK_DRAFT_SECRET`, empty
by default. A client-only, CSRF-protected POST delivers a folder-specific
key with `private, no-store`. The browser imports a non-extractable AES-GCM
key, uses fresh nonces and stores only ciphertext under opaque IDs. No key
is in SSR, GET, storage or cross-tab messages. Each mounted form owns a
record and browser Web Lock. Recovery forks instead of replacing a live
tab's checkpoint. Revision checks also protect edits made during a save,
encryption or asynchronous checkpoint cleanup. Failed writes retain older
valid data and do not disable typing. Both disposable launchers clear the
new secret; their executed guard test covers inherited values.

The form retains plain inputs, a stable Note label and 48px capture controls.
It shows the normalized .md name under Notebook without a filesystem path,
and reports each Git outcome separately. Files and recovered source text
remain inert. Setup, key rotation, failure and recovery are documented in
`docs/notebook-capture.md` and the product spec reflects the new behavior.

### First submission

- 79 tests passed in eight focused suites: notebookDrafts, notebookDraftKey,
  notebookFiles, notebookGit, notebookLaunchers, verify-lor, shots and look.
  Run with `pnpm exec vitest run --maxWorkers=1` followed by those eight
  `tests/<name>.test.ts` paths. Prefix with `LOR_ENV_FILE=/dev/null`,
  `PGHOST` set to the absolute test socket directory and
  `DATABASE_URL="postgres:///life_on_rails_test?host=$PGHOST"`.
- `pnpm typecheck` passed with the same isolated env and database settings.
- `LOR_NOTEBOOK_TEST_OUT=/tmp/lor-verify/life-on-rails-capture/lor-kmdc node --test tests/notebook-capture.browser.mjs`
  passed against the committed code. The test creates its own temporary
  Notebook and Git root, isolated mode-0600 env file and disposable browser
  context. It uses only the specified test socket/database and loopback
  port 3979, with jobs, channels, credentials and external listeners off.
  It tears down the server and removes the fixture. No live data or
  configuration was opened. No application build was run here.
- Browser cases cover offline typing/close/reopen, exact recovery, Git on
  and off, lost replies, matching and different existing files, a missing
  attempt checked before explicit retry, uncertain-save recovery, a late
  acknowledgement, two tabs recovering the same live draft, discard,
  quota, key rotation, malformed records and denied storage. The suite
  also checks CSRF, no-store, no GET/SSR key, no plaintext storage or
  broadcasts, the actual lab CSP, inert content, no phone overflow and
  unchanged Git HEAD, shared index and unrelated working file.
- The fixture invokes verify-lor's `scripts/ui-check.mjs` for its path
  screenshot and asset MIME checks. Its own browser checks report no
  script/stylesheet errors or page errors. Existing verify-lor guards
  were retained and their tests passed. The standard Notebook-disabled
  launchers were not repurposed for this positive fixture.
- A concurrent browser/Vitest run exceeded the existing 5-second timeout
  in two tests while this host was busy. Running the focused suites with
  one worker after the browser exited passed all 79. No timeout or
  assertion was weakened.

### UI evidence

Producer: this item's implementation thread. Surface: disposable Vite
fixture at `127.0.0.1:3979`, committed code `58cabc53e283020b6319261baa0a8d71c9630e87`.
Evidence directory: `/tmp/lor-verify/life-on-rails-capture/lor-kmdc/`.

- `result.json` records the source commit, allowed fixture database,
  cases, ten explicit create requests, six checks and no browser errors.
- `offline-checkpoint-phone.png` and `recovered-phone.png` show protected
  offline text and its exact recovered name and body at 390px.
- `saved-git-phone.png`, `lost-reply-confirmed.png` and
  `conflict-phone.png` show the three distinct save/reconciliation states.
- `checkpoint-failure-phone.png`, `rotated-key-retained.png`,
  `recovery-disabled-desktop.png` and `storage-denied.png` show the limits
  while the input remains usable.
- `saved-without-git-desktop.png` proves ordinary file capture with Git off.
- `verify-lor/notebook-files.png` and its `.log` are the existing UI
  harness's path proof. `fixture.log` and `browser-errors.json` retain
  diagnostics without draft names, bodies or keys.

The verify-lor evidence inventory, including SHA-256 for every artifact,
is `/tmp/lor-verify/life-on-rails-capture/lor-kmdc-manifest.json`.
`result.json` has SHA-256
`3f8a00069d01ffc6d26c5892d6b55618e59dc07e453bc1076973a01e26a6c783`.
Atelier v3 here has no `evidence record` command, so this report is the
surface receipt and the verify-lor inventory supplies artifact hashes.

### Second submission

Commit `50ebf9d5` takes the socket from an explicit absolute `PGHOST`.
The fixture refuses a missing socket setting before opening a browser.
The lost-reply banner test and immediate-discard test failed on the first
submission. Both pass after clearing the banner on confirmation and
waiting for the session lock before deleting recovered data (1-3dl5.4).
An explicit name refusal still gets one read-only check. An unreadable
name now permits a different name without touching the existing symlink
(1-3dl5.3). A lost reply still keeps the original attempt for verification.

All 80 focused tests and typecheck passed. Both Vite and the production
copy passed 22 cases, 12 creates and 7 checks with zero asset or page
errors. The Vite evidence is in the sibling `lor-kmdc-recheck` directory.
Its result digest is
`da376eabce3add643bc7aa100f5719ec4f661b3175a5f6adb52bf75c61be2992`.
The production trial used a boat build of the combined source tree
`a771cf5f199def059a893b6a35e6c4d75bdc694e` on a disposable host copy
with port 3982 and the tree and bundle IDs recorded instead of HEAD.
The bundle digest is
`f30453b938554af6bf57419beb6a6c083f16937f017f90995c328e3055185926`.
The build included the tracked ignore file and checked that the stylesheet
named by the server existed in the client assets. Omitting that file in
a prior transfer produced mismatched asset names. No service was changed.

### Limits and next check

Recovery requires reconnecting to the same origin, enabled Notebook and
secret after closing. Browser eviction, clearing site data and losing the
previous secret can lose recovery. There is no offline cold launch,
background replay, second-device sync or new Git retry/repair endpoint.
Without browser Web Locks, source checkpoints are retained and can appear
as duplicate recovery entries. Encryption does not protect against a
compromised app or browser. Evidence under /tmp is lost at reboot; retain
it before that if review has not finished.

No push, merge, live service change or additional agent was started. The
branch is left checked out for independent review.

### Responses

- 1-3dl5.1: fixed in 50ebf9d5080e5df04c722d43bf1e81c758933247
- 1-3dl5.2: fixed in 50ebf9d5080e5df04c722d43bf1e81c758933247
