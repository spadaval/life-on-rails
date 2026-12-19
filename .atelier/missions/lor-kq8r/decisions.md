# Keep a thought through a failed capture

## Where can a browser draft stay?

The [form](../../../src/routes/notebook-files.tsx) loses memory when its
tab closes. The [lab](../../../scripts/lab/serve.mjs) can use storage on
the same origin, even though its policy blocks connections to the app.
Do not put a note, a file name or a key in plaintext browser storage.

Enable recovery with a dedicated random operator secret in the env file.
Use established Web Crypto authenticated encryption with a new nonce per
write. An authenticated, no-store same-origin request supplies only a
folder-specific draft key, never the operator secret. Keep the key in
memory while editing. Reload requires reconnecting to the same enabled
Notebook. No service worker, cached server pages, new login or key prompt.
This protects stored text from a casual reader of browser storage. It
cannot protect against a compromised app, deletion or eviction.

Use separate opaque draft IDs. Prevent one tab from silently replacing
another's work and a late acknowledgement from deleting a newer edit.
Report local protection only after the write completes. Keep typing and
copying possible when protection is off, blocked or full. An older or
unreadable checkpoint is not authorization to discard it. Keep the key
out of server-rendered state, GET, storage and cross-tab messages.
Use a protected POST from the client after hydration. Never send draft
text, names or keys over a BroadcastChannel.

## How can a file get into Git in isolation?

Keep file creation as the primary operation. Add an optional local Git
history at a dedicated private ref outside heads and tags in an explicitly
selected existing repository. Start with an empty tree containing only
captured files. A private index alone is insufficient. Advancing the
editor's HEAD without updating its index stages a deletion of the new file.
Never update either. No automatic push, checkout, scan or remote access.
Use Git plumbing with hooks, filters and inherited Git overrides disabled.
Publish atomically against the expected previous ref. Preserve unrelated
paths and reject a competing change. If a different capture wins the
ref update, recheck the path and rebuild against the new tip within a
bounded number of attempts. Report an unrecorded file on contention.
An existing identical blob needs no new commit. If a filename was reused
with different bytes after deletion on disk, retain the previous Git copy
and report that the new file has no matching snapshot. Never replace it.
Take the canonical root only from explicit operator configuration. Neither
a parent discovered by walking up nor the application repository is an
appropriate default.

Record precisely the submitted file bytes. Never stage a later editor
change or replace a different existing entry. Treat the supplied folder,
project root and path as distinct trust boundaries. Keep the current file
reader and the no-clobber link operation. A Git failure cannot roll back
the ordinary file or turn a successful file write into a failed create.

## What counts as saved?

The [current ID](../../../src/server/notebookFiles.ts) identifies a name.
After a lost acknowledgement, compare the exact attempted name and bytes
with a fresh read under the same file rules. Report a matching existing
file honestly, without attributing its authorship. Keep the draft on a
mismatch, missing file or uncertain read. A conflict on Create may
also be a lost acknowledgement. Verify before suggesting a new name. Do not create, record or retry
without an explicit action. Distinguish a confirmed file with missing Git
history. No request may overwrite an existing name.


## Where can this be tested?

Keep both test launchers empty of the Notebook directory, Git root
and draft secret. Use a dedicated loopback Vite fixture with temporary
directories, a private test env file, jobs off and a disposable database
for the positive case. Keep the production folder and credentials out.
