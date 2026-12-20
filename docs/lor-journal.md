# Review one saved journal file and import its exact bytes

`lor-journal` is a local command for an **already enrolled** dated writer.
It uses the real vault adapter and `DatedWriter`, with no HTTP call, watcher,
editor process, adapter flag or activation command. It never installs itself.
Enrollment, backup, displaced-file recovery and reversal remain in
[dated-writer.md](dated-writer.md).

## Ordinary use

An operator can install a symlink named `lor-journal` on their local `PATH`
pointing to the executable `scripts/lor-journal.mjs` in a trusted checkout
with its dependencies installed. The launcher reads the single normal LoR
env file, `~/.config/life-on-rails/env` (or explicit `LOR_ENV_FILE`). It parses
the file as data and never sources shell. Process environment values take
precedence, including an explicit empty value. Only these settings select
the installation:

```dotenv
LOR_DATED_MODE=git
LOR_DATED_REPOSITORY=/absolute/canonical/private/vault
LOR_DATED_PREFIX=Journal
DATABASE_URL=postgres:///database_name?host=/absolute/local/socket
```

These are the serving settings too. No second settings file or adapter
selection is needed. The database URL must use the dated writer's narrow
local Unix socket form. Disabled, unenrolled and reversed installations
refuse; setting `git` cannot reactivate a reversed writer.

```sh
lor-journal status
lor-journal review days/2026-12-01
lor-journal review weeks/2026-w53
```

Both status and review check the four database triggers that guard the
published notes. If any are missing or disabled after a restore, stop and
[check the restored installation](dated-writer.md) before editing.

Status lists only slugs, published base versions, file states and whether a
session owns each note. It omits bodies, diffs, titles, absolute paths,
session IDs and digests. Unenrolled files produce only a count. New dates
must first be created through LoR; the helper never adopts an arbitrary file.

Review shows only the selected note's relative path, base, file state,
saved SHA256, escaped line changes and a copyable import command, for example:

```sh
'lor-journal' import days/2026-12-01 --base 3 --digest <the-64-hex-digest-printed-by-review>
```

The actual output contains the full saved digest and actual base, with no
placeholder. Each change line is a JSON string prefixed with `-`, `+` or a
space. Newline bytes belong to the quoted line: `\r\n` differs from `\n`,
and a last line without `\n` stays that way. Unicode text remains readable;
terminal, invisible format and bidirectional controls are escaped. BOMs
appear as `\ufeff`. This is a line comparison, without Markdown rendering,
colors or terminal control execution. Empty files have zero lines.

Save **and close** the editor before running that command. The helper
compares the saved digest and published base again through the existing
writer. A save after review refuses rather than importing unseen bytes.
A stale base refuses; preserve the saved file and review it again. The
command returns a version and outcome without printing the body. An import
creates a retained `via=file`, `note=file-edit` version and releases any
session for that note. A clean import creates no version.

An import derives a stable operation ID from the slug, reviewed base and
digest. Keep the exact command after a missed reply. Repeating a completed
changed import reports `already-published`, without creating a second
version. If the file has since changed, the helper instead requires another
review. A clean no-op consumes no receipt, as in the underlying writer.

## Claim before editing, and resume a session

An ordinary editor rename save needs no claim. A claim also blocks app and
agent writes before the editor saves its first draft:

```sh
lor-journal claim days/2026-12-01 --base 3 --session december-day-edit
```

Choose and retain the session ID. Repeating the identical claim resumes a
clean interrupted session without adding history. The claim refuses if the
base moved or an unclaimed draft already exists. It does not launch an
editor. Open the ordinary Markdown file yourself, edit it, save and close
the editor, then review and run the printed import command.

If no bytes changed, save and close the editor, then either import the clean
file using its review command or release the saved clean session:

```sh
lor-journal release days/2026-12-01 --session december-day-edit
```

Release refuses a dirty or missing file. A disconnected editor may still
have an unsaved buffer: no command detects that buffer or infers that the
editor closed. Reopening ownership is a deliberate action with the retained
ID; it is never a timeout or automatic release.

## Inspection and recovery limits

Status and review use `datedFileStatus` and a read-only SQL transaction,
under the publisher's advisory lock. They check installation identity,
active control state, publication journal, file state and synchronized
revision without opening the writer. They never reconcile, enroll, update
the index or advance a ref. Capturing status reads the dated directories
and private recovery state in memory; it does not print every note.

Known pending publication, unfinished file installation or a displaced-file
conflict refuses with a runbook message. The helper offers no resolution or
reconcile command. Retained historical drafts from completed imports are
preserved and do not by themselves mean recovery is pending. Missing or
invalid UTF-8 files get a review status with no import command. Unsafe paths
refuse with a generic diagnostic that omits paths and note contents.

Explicit import, claim and release open the existing writer after the
read-only precheck. Its normal locking, verification and publication rules
remain authoritative, including reconciliation if another publisher starts
work between precheck and opening. The helper introduces no competing writer
or extra transactional protocol. It cannot resolve conflicting displaced
bytes, and it never assumes that an editor stopped writing. Stop external
editors before import; preserve drafts and follow the operator runbook on
any pending-publication refusal.

## Source-checkout tests

Running `node scripts/lor-journal.mjs` directly never reads normal settings.
Other than help, it requires `--test-config` naming a temporary local JSON
file, `synthetic: true`, a temporary canonical synthetic Git repository and
a disposable database ending in `_test`. `DATABASE_URL` and
`LOR_TEST_DATABASE_URL` must both match the explicit JSON URL. A local socket
is mandatory. The fixture database must already have the schema; this helper
runs no migrations. Both temporary paths must be beneath the system temp
directory. The fixture must already have an explicitly enrolled dated
writer, created separately using the dated-writer operator API.

The JSON has exactly the installation settings above plus `synthetic`:

```json
{
  "synthetic": true,
  "LOR_DATED_MODE": "git",
  "LOR_DATED_REPOSITORY": "/tmp/synthetic-journal/vault",
  "LOR_DATED_PREFIX": "Journal",
  "DATABASE_URL": "postgres:///journal_test?host=/absolute/test/socket"
}
```

Use only fictional content. Set these before starting a source command:

```sh
export LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1
export DATABASE_URL="$JOURNAL_TEST_DATABASE_URL"
export LOR_TEST_DATABASE_URL="$JOURNAL_TEST_DATABASE_URL"
node scripts/lor-journal.mjs --test-config "$JOURNAL_TEST_CONFIG" status
node scripts/lor-journal.mjs --test-config "$JOURNAL_TEST_CONFIG" review days/2026-12-01
```

The source review command includes the exact executable, checkout launcher
and test config paths with shell quoting, so it remains copyable from a
different directory while those test environment values remain set. Launcher
paths containing control characters refuse rather than emitting them.

Run the focused tests serially against a pre-migrated disposable socket DB:

```sh
pnpm exec vitest run --config vitest.dated-writer.config.ts tests/dated-writer/journal.test.ts
pnpm typecheck
atelier check
git diff --check
```

The shared preflight supports an ordinary PostgreSQL 18 database owner
without monitoring grants. See the [socket identity proof and its limits](page-archive.md#socket-identity-as-an-ordinary-owner)
for the hidden-setting check and its focused regressions. Keep the existing
source, recovery and backup fixture URLs explicit when running
`pnpm test:dated-writer`; those tests reset their dedicated copies and do not
migrate them. Production builds and integrated adoption rehearsals remain
separate checks.

The focused suite owns the selected synthetic database's page fixtures and
dated/topic control schemas; it resets them between cases. Never point it
at another fixture owner's concurrent run. It exercises source and temporary
installed-symlink dispatch, exact import commands, ordinary saves, claimed
sessions, retained history, unrelated drafts/index, privacy, changed files,
stale bases, repeats, missing/invalid files, disabled/reversed mode and
pending publication/file recovery. Its temporary symlinks/configurations
are removed by teardown. It installs no launcher on the host.

To remove an operator-installed helper, remove only its launcher symlink.
Keep the vault, ref, retained drafts and database intact. Removing the helper
does not reverse enrollment; reversal is a separate runbook operation.
