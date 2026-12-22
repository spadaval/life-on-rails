# Recover a captured Markdown file

Notebook file creation is exclusive: it never replaces an existing name.
The Notebook is a folder of ordinary files, not LoR pages. Set `LOR_NOTEBOOK_DIR` to its canonical
absolute path, without symlinks. If it is inside the [vault](notes-in-files.md), new files are
committed and pushed with the other notes. Both standard UI launchers clear the folder and the
draft secret; for a trial use temporary folders, your own env file and the test database.

## Server function contract

Call the exported TanStack server functions in
`src/server/functions/notebookFiles.ts`; their generated transport URLs are
not a stable API. Both writes and checks take only `{ name, body }`. Names
are trimmed, `.md` is appended when absent, and the existing filename and
1 MiB UTF-8 rules apply. Bodies are never trimmed or normalized; CRLF, LF,
Unicode and trailing whitespace remain exact.

| Function | Result |
| --- | --- |
| `createNotebookFileFn` (POST) | `{ id }` after exclusive file creation; existing `{ error }` results otherwise. |
| `checkNotebookFileFn` (POST) | `{ match: "match", id }` only when a freshly read file has the exact attempted name and bytes. Otherwise `{ match: "mismatch" \| "missing" \| "uncertain" }`, or an existing input/folder `{ error }`. |
| `getNotebookFilesFn` (GET) | Existing listing and bounded read by opaque ID. |

Create and check require same-origin CSRF validation. Accepted calls and
reads return `Cache-Control: private, no-store`. The check resolves names
from the listing and uses the normal bounded reader. Hidden files, links,
invalid UTF-8, oversized files and uncertain reads cannot match. It returns
no content, filesystem path, timestamp, author or new recovery identifier.
An ID identifies a name, not a particular writer or version. A match means
those bytes were read now; another editor can change them afterward.

The check never creates a file or resubmits the draft.
After a lost reply or a create conflict, explicitly check the attempted
name and body. A matching existing file does not establish authorship.
Keep the draft on mismatch, missing or uncertainty. Do not automatically
create again or rename it.

The form shows the normalized filename under Notebook.
After a lost reply or create conflict it checks the exact attempted name and
bytes automatically, without another create. If the server explicitly
refused the create because the name was taken, an unreadable or different
file stays untouched. Choose another name. If the reply was lost and the
file is unreadable, use **Check save** after reconnecting. A missing file
permits a new explicit create. Matching bytes confirm the file without
claiming who wrote it.
A reply for an earlier revision never clears text typed while it was saving.

## Recover a private device draft

Recovery is separately off by default. Generate a dedicated 32-byte random
secret with `openssl rand -hex 32` and place its 64 hex characters in
`LOR_NOTEBOOK_DRAFT_SECRET` in the private operator env file (mode 0600).
Do not reuse an API token or backup key. Restart the service
after changing configuration. An empty or malformed secret disables recovery;
it does not disable file creation.

After loading Notebook online, type in **New file**. The status says
**Protected on this device** only after the latest encrypted checkpoint
finishes writing, 350 ms after typing pauses. Keep typing offline in that
already loaded form. After closing the tab, reconnect to the same app origin,
Notebook folder and secret. **Device drafts** offers **Recover** for each
draft. Recovery restores text to a form; it never creates a file. **Create
file** is always explicit. A recovered uncertain attempt offers **Check save**
before another create. **Discard draft** asks before removing its checkpoint.
A confirmed matching file removes only the corresponding revision.

The browser imports a folder-specific AES-GCM key as non-extractable through
a client-only CSRF-protected POST with `private, no-store`. No key is in SSR
or a GET response. Each checkpoint uses a fresh random nonce and authenticates
its opaque storage ID. Persistent storage holds only encrypted records under
opaque IDs. Text, filenames, keys and timestamps are not stored in plaintext
or sent in cross-tab messages. Each form owns a different ID and holds an opaque browser Web Lock while
editing; recovering in two tabs forks their records. A checkpoint owned by
an open tab is retained. Without Web Locks, source checkpoints are retained
and recovery may show duplicates. One tab cannot discard the other tab's edits.
Keep the app and its scripts trusted: this protects stored text against casual
inspection, not a compromised app, browser, extension or operating system.
The lab's existing CSP blocks the key request; it can still delete ciphertext.

If storage is blocked, full or fails, typing and explicit file saves remain
available. The form says the latest edit is unprotected and retains the older
valid checkpoint where possible. Copy the latest text or leave the tab open.
Closing before **Protected on this device** can lose the latest edit. There is
no unload-time promise, background replay, offline cold launch, service worker,
second-device sync, retention or backup. Browser eviction, clearing site data,
private browsing shutdown or moving to a different origin can remove recovery.

Rotation gives the same folder a new key and opaque namespace. Changing the
configured folder does the same. Old or malformed records remain untouched;
the UI says some checkpoints cannot be read. To recover an older checkpoint,
restore the previous secret and folder, reconnect, recover and save or copy
its text, then rotate again. Keep the previous secret securely until those
checkpoints are handled. LoR has no key archive or re-encryption service.

## Reproduce the browser trial

Set `PGHOST` to the absolute socket directory of a local test cluster
with a migrated `life_on_rails_test` database. From this checkout run

```sh
export PGHOST=/path/to/test/socket
export LOR_NOTEBOOK_TEST_OUT="$(mktemp -d)"
node --test tests/notebook-capture.browser.mjs
```

The fixture starts Vite on `127.0.0.1:3979`, never builds application assets,
and shuts it down afterward. It creates a fresh temporary Notebook, synthetic secret,
mode-0600 isolated env file and disposable browser context. The fixture builds its own URL for
`life_on_rails_test` on that socket. It refuses a missing or relative
socket path. Jobs, channels, credentials and external listeners are
cleared. No seed or table cleanup is needed. The suite reuses the
production lab policy for its disposable static page, checks the CSRF and
no-store contract, and rejects broken script and stylesheet responses.
The standard verify-lor launchers remain disabled for Notebook access.

Screenshots, `result.json` and `fixture.log` go to the selected evidence
folder. Omit `LOR_NOTEBOOK_TEST_OUT` for an automatically removed trial;
`LOR_NOTEBOOK_TEST_KEEP=1` retains the temporary fixture for investigation.
To repeat the trial against production assets, put the boat build for this
revision in `dist/` and run the same command with
`LOR_NOTEBOOK_TEST_PRODUCTION=1`. This starts `scripts/serve.mjs` in place
of Vite. Use a disposable checkout and a fresh evidence folder.
