# Review one enrolled note and import exactly that edit

`lor-topic` publishes a saved Markdown draft in an **already installed** topic
group, including existing notes explicitly added by the operator through
[reviewed admission](topic-admission.md). Saving a file alone leaves it
unpublished. Other readers keep the published version, and a competing app save
refuses while the file differs or a session owns it. An unapproved neighbor
keeps its ordinary SQL path, even when it shares a folder or has a Markdown
file beside an enrolled note.

Installation, backup, reversal and displaced-file recovery remain in the
[operator runbook](installed-topic-writer.md). The helper uses that installed
operator API. It neither activates ownership nor starts the application or jobs.
Local Markdown grants no assistant authority. The journal continues to use
[lor-journal](lor-journal.md), its own settings, history and sessions.

## Install the command once

In a trusted checkout with dependencies installed, place a symlink named
`lor-topic` on your local PATH, pointing to executable `scripts/lor-topic.mjs`.
For example, using your actual absolute checkout path:

```sh
ln -s /absolute/trusted/checkout/scripts/lor-topic.mjs "$HOME/.local/bin/lor-topic"
```

The launcher parses `~/.config/life-on-rails/env`, or explicit `LOR_ENV_FILE`,
as data. It never evaluates shell commands. If you name a file, it must exist.
With no explicit path, the default file can be absent. Only the four settings
below select the installation. Environment values take precedence, even when
empty.

```dotenv
LOR_TOPIC_MODE=git
LOR_TOPIC_REPOSITORY=/absolute/canonical/private/vault
LOR_TOPIC_PREFIX=Wiki
DATABASE_URL=postgres:///database_name?host=/absolute/local/socket
```

The repository must already own the installed topic group and its local private
Git exclusions. There is no default repository or database and no adapter flag.
With all four values in the environment, the env file may be absent. The
command needs Node on PATH and works from any directory, with only HOME and
PATH when the private env file contains the settings. Disabled, missing,
substituted, unowned and reversed installations refuse. Setting `git` does not
reactivate a reversed installation. To uninstall, remove only the launcher
symlink. Keep the vault, history and database.

## Save, review, import

```sh
lor-topic status
lor-topic review topics/airship
lor-topic review topics/maps/harbor
lor-topic review projects/maps/observatory
```

Status lists enrolled slugs, published base versions, file states and whether
each session is claimed. It prints no titles, bodies, session IDs, digests or
absolute vault paths. Unenrolled files produce only a count. The helper never
adopts them, even if their names start with `topics/`.

Use the original reviewed slug for an admitted note. For example,
`projects/maps/observatory` names `Wiki/authored/projects/maps/observatory.md`.
An original topic still names `Wiki/topics/maps/harbor.md`. The helper and
publisher use the same `topicPath` mapping and verified membership. A path,
purpose label or file alone cannot add a member. Claim, release, review and
import work for either kind of existing member, with the same flags and
acknowledgement format. Original saved commands and receipts remain valid
after admission.

Review shows the selected relative file, installation UUID, base, file state,
saved SHA256 and **only changed body lines**. Each removed or added line is a
JSON string prefixed with `-` or `+`. Line endings belong to the string:
`\r\n` differs from `\n`, an absent final newline stays absent, and an empty
file has no lines. Unicode text stays readable; terminal, bidirectional and
invisible controls, including BOMs, are escaped. Nothing renders Markdown or
executes text from a page. Unchanged context and other pages' bodies are omitted.

Review prints a complete copyable command with actual values:

```sh
'lor-topic' import topics/airship --base 4 --digest <SHA256> --installation <UUID> --ack <SHA256>
```

Save **and close** the editor, inspect the changes, then run the exact command.
Do not substitute the placeholders above by hand. The acknowledgement binds
the installation, exact slug, base and observed file digest. It is an edit
identifier, not a password or permission grant. Changing any target flag
invalidates it, including another topic with identical bytes. The writer
rechecks identity, current base and saved bytes under its publisher lock. A
later editor save refuses and keeps that edit. No command can see an unsaved
editor buffer or guarantee an editor has stopped writing.

An import reports the version and outcome without printing the body. Changed
imports create retained `via=file`, `note=file-edit` versions and release that
topic's session. A clean acknowledgement creates no page version, releases a
clean session if present, and records its receipt too. Keep the exact command
after a lost reply. A new process repeats it with deterministic operation ID
`topic:<ack>` and reports `already-published` with success, without creating a
second version. If the file has since changed, review that newer edit first;
the old command refuses rather than claiming the newer edit was saved.

## Claim and release a file session

A regular editor rename save needs no session. Claim before editing to block
app and agent writes while your editor still has its first unsaved buffer:

```sh
lor-topic claim topics/maps/harbor --base 4 --session harbor-edit
```

Retain the ID. Repeating the same claim resumes that session without another
history entry. A conflicting owner, stale base or unclaimed saved draft
refuses. Ownership never expires automatically. Save and close the editor,
review the file, and import using the printed command. To abandon a clean
session without changing the page:

```sh
lor-topic release topics/maps/harbor --session harbor-edit
```

Release requires the matching ID and clean saved bytes. A dirty, missing or
unsafe file refuses. Topic commands neither release nor import a journal
session, even if its ID matches a topic session.

## Keep both variants when clients conflict

Keep the browser draft in its editor or save a separate private copy. Preserve
the disk draft too. A file session or differing disk draft blocks a competing
app write; the refusal does not merge either draft. If the app already
published a newer version before your file save, the old acknowledgement
returns `stale-base` and leaves both versions intact.

Run review again to compare the current published body with your saved file.
Choose the combined text yourself, save it to the enrolled file, close the
editor and review again. Import only that new acknowledgement. To keep the
app's variant, retain your disk draft elsewhere, then copy the verified
published body back to the file exactly and release the clean session. Use
ordinary page read/history commands to obtain and compare published versions.
Do not retry the refused app save blindly or delete history to clear a refusal.

## Pending publication and displaced drafts

A pending admission blocks every author command, including commands for an
original topic. Preserve the approval and all working and recovery files.
Only the operator can resume that exact admission, resolve its file race or
cancel it before publication. Follow [admission recovery](topic-admission.md#resume-cancel-and-recover-a-file-race).
The helper never makes those decisions. After completion, the selected note
is an ordinary member. After cancellation, original members remain usable and
the cancelled selection stays in SQL. A stale or cancelled approval cannot be
resumed by reviewing or importing its file. Reversal disables every helper
command, including previously acknowledged imports, without replaying history
over newer SQL edits. The journal remains independent in each case.

Missing or invalid UTF-8 files get a review with no import command. Unsafe
paths, missing guards, unresolved file recovery and unavailable storage refuse
without exposing OS errors or bodies. Keep every artifact on a refusal.
Every author command checks that Git, SQL and the file records agree on the
published version. A new file on disk can still be waiting for SQL. In that
case the command refuses with a pending publication message, even if the file
is missing or unreadable as UTF-8. Status and review can resume publication
metadata through the installed API. They never finish a file installation or
approve recovery. Claim, release and import then use the writer's normal
locking and reconciliation rules.

For ambiguous recovery, stop editors and follow the
[operator recovery contract](installed-topic-writer.md#drafts-sessions-and-recovery).
Use the absolute trusted checkout path, so these low-level commands work from
an unrelated directory too. Set `LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1
LOR_TEST_SKIP_BOOT=1` before invoking them. Pass the already selected database,
repository and prefix explicitly to every command:

```sh
node --import /absolute/trusted/checkout/node_modules/tsx/dist/loader.mjs \
  /absolute/trusted/checkout/scripts/topic-pages.ts files-status \
  --database-url "$DATABASE_URL" --repository "$LOR_TOPIC_REPOSITORY" --prefix "$LOR_TOPIC_PREFIX"
```

Keep this JSON private. Inspect the published body, working file, sessions and
every retained recovery copy. `resolve-files` requires that exact
`installation`, `observed` fingerprint and confirmation
`retain all drafts and finish the published file` (the exported
`FILE_RESOLUTION` constant). A subsequent change invalidates the observation.
Resolve only after comparing all copies, then run the same operator's
`reconcile` with the three explicit selection flags. This finishes an already
published file; it does not publish a draft. Recovery copies remain available.
To choose one, copy its bytes into the enrolled working file, run `lor-topic
review` again and import the new acknowledgement. Never overwrite or discard
a draft just to force a command through. Keep the original acknowledgement
when publication is pending and retry only after reconciliation and comparison.

For a fictional admitted `projects/maps/observatory`, the following Bash example
uses the same existing operator commands from any directory. Set `NODE` and
`LOR_CHECKOUT` to the trusted executable and checkout, the three installation
settings explicitly, and `FILE_STATUS` to a new private JSON file. Stop editors
first. Run the first block, inspect **every** copy in the JSON, then run the
second block only if retaining those drafts and finishing the already published
file is the intended recovery:

```bash
umask 077
export LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1
export DATABASE_URL LOR_TOPIC_REPOSITORY LOR_TOPIC_PREFIX
export LOR_TOPIC_MODE=git
operator=("$NODE" --import "$LOR_CHECKOUT/node_modules/tsx/dist/loader.mjs"
          "$LOR_CHECKOUT/scripts/topic-pages.ts")
connection=(--database-url "$DATABASE_URL" --repository "$LOR_TOPIC_REPOSITORY"
            --prefix "$LOR_TOPIC_PREFIX")
"${operator[@]}" files-status "${connection[@]}" > "$FILE_STATUS"
```

```bash
installation=$("$NODE" -e 'console.log(JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8")).installation)' "$FILE_STATUS")
observed=$("$NODE" -e 'console.log(JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8")).observed)' "$FILE_STATUS")
"${operator[@]}" resolve-files "${connection[@]}" --installation "$installation" \
  --observed "$observed" --confirmation 'retain all drafts and finish the published file'
"${operator[@]}" reconcile "${connection[@]}"
lor-topic review projects/maps/observatory
```

The final review compares the installed publication with its current working
file. To publish a retained variant instead, preserve that working file first,
copy the deliberately selected retained bytes into
`Wiki/authored/projects/maps/observatory.md`, close the editor, and review again.
Import only the command from that new review. The integration test executes
`files-status`, `resolve-files` and `reconcile` from an unrelated directory and
then imports a retained fictional variant. None of these commands admits a
page or completes a pending admission.

## Isolated source tests

Direct `node scripts/lor-topic.mjs` only permits help or `--test-config` with
an absolute temporary JSON file, `synthetic: true`, a temporary canonical
repository, and an explicit local socket database ending in `_test`.
`DATABASE_URL` and `LOR_TEST_DATABASE_URL` must both match that JSON. Set
`LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1` before launch.
The JSON contains the four settings above plus `synthetic`. Source review
prints its absolute executable, launcher and fixture paths with shell quoting.
It refuses control characters in those paths. No host launcher is installed.

Run serially on dedicated, already prepared fictional databases, with the
installed suite's explicit source/target/socket environment:

```sh
node node_modules/vitest/vitest.mjs run --config vitest.topic-helper.config.ts
node node_modules/typescript/bin/tsc --noEmit
```

The dedicated config includes `tests/installed-topic-writer/helper.test.ts`
and `tests/installed-topic-writer/helper-admission.test.ts`.
The installed writer config also includes them; do not run them concurrently.
The suite resets only checked handles for its source fixture. It exercises
source and temporary installed launchers, an unrelated cwd/minimal environment,
exact line endings, empty files, discarded replies and new-process receipts,
target binding, nested paths, racing files, competing app versions, sessions,
journal isolation, new SQL topics and explicit retained-draft recovery. These
checks also cover nested admitted notes, unapproved siblings, cancelled and
interrupted admissions, original receipt replay after membership grows, and
reversal with newer SQL and journal edits. They do not replace integrated
production build and owner exercises.
