---
schema: atelier.mission
schema_version: 3
id: lor-kq8r
title: Keep a Markdown capture through a lost reply, a reload and a conflicting file
status: open
labels: []
lead: mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
planners:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
created_at: 2026-12-19T17:58:30.720Z
---

## Why

On 19 December 2026 the owner asked for ordinary Markdown capture that
survives a failed save, an offline edit and a conflict without touching
unrelated Git work. At 99ca0d89 an offline Create file kept the thought in
the open form. Closing the tab and returning online lost the draft.
The server's exclusive create protected the other file.

## Outcome

In an already loaded Notebook, write a thought without choosing a repository.
Keep typing offline. After reconnecting and reopening, recover a private
draft without resubmitting it. An explicit save leaves an ordinary file.
When local Git recording is enabled it also records only the exact captured
bytes for later recovery. Never overwrite the other person's edit or
confuse a local draft, a saved file and its Git copy.

## Success criteria

- In a disposable browser profile, run the real file form and server
  functions with a temporary folder and fictional Markdown. Cut the
  network while editing and close the tab after a checkpoint. After
  reconnecting recover the exact name and text. Simulate a lost reply
  after creation and a competing file. Verify one file, no automatic
  retry, no clobber and a clear next action. Test separate tabs, a failed
  checkpoint, discard and a narrow screen. Retain the no-store reads.
- In a temporary Git repository stage an unrelated edit, race a save
  with another writer, interrupt Git and read back the captured file
  and its local Git copy. Verify unchanged HEAD, shared index and
  unrelated files. No Git operations when recording is off.
- Run the focused suites, typecheck and browser checks with recording
  enabled and disabled. Document setup, failure and recovery. A cold
  launch while disconnected, editing existing files and syncing a
  second device are outside this trial.

## Scope

First add local recording and exact-byte reconciliation to file capture.
Then update the form and add private device recovery. Use disposable
fixtures and the existing test guards. Keep the independent wiki, phone
inbox, lab, serving listeners, sign-in and editor unchanged.

## Authority

Use fictional data only. No live switch, remote delivery, automatic push,
background replay, new service, activation of file content as instructions
or change to a standing role. Keep both options off without an explicit
operator setting. Do not place a key in a repository or browser storage.

## Result

A completed device checkpoint survived a tab close after offline typing.
Reopening did not write a file. A lost reply triggered one check and no
repeat create. A different file kept both texts. A refused unreadable
name allowed a new name. Independent probes preserved the branch,
unstaged edits and the exact index, including a staged deletion,
a conflict and a live index lock. The optional local capture ref held
only the requested file bytes.

Both items passed on the second review. From first submission to approval
lor-f4wz took 21 minutes and lor-kmdc took 19 minutes. Review caught
a bundled path check, damaged refs and stale save notices. Independent
acceptance also found a missing no-input handler in the transport test.
The reviewed fix in lor-ofar passed all 425 unit tests and typecheck.
The [browser trial](../../../tests/notebook-capture.browser.mjs) passed
22 cases in development and against a production build with 12 creates,
seven verification requests and no script, stylesheet or page errors.
See [setup and recovery](../../../docs/notebook-capture.md).

The trial used fictional files. Both settings remain optional and
default off. No cold offline startup, cross-device recovery or cloud
backup is implied. Keep the same folder, origin, secret and browser
storage to recover drafts. A capture ref is local to that clone.

## Plan responses

- 1-u47o.1: fixed in 880d55782d121021afbb6f99b6042c6f5fe0ecbc
- 1-u47o.2: fixed in 880d55782d121021afbb6f99b6042c6f5fe0ecbc
- 1-u47o.3: fixed in 880d55782d121021afbb6f99b6042c6f5fe0ecbc
- 1-u47o.4: fixed in 880d55782d121021afbb6f99b6042c6f5fe0ecbc
- 1-6a1e.1: fixed in 880d55782d121021afbb6f99b6042c6f5fe0ecbc
- 1-6a1e.2: fixed in 880d55782d121021afbb6f99b6042c6f5fe0ecbc
- 1-6a1e.3: fixed in 880d55782d121021afbb6f99b6042c6f5fe0ecbc

## Authorization

- Go-ahead from human for the plan at 9c068bccf85e23438f3eaec8c21e8552a09df7eb, relayed by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2, 2026-12-19T18:14:35.089Z: just implement the thing.
