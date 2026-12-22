# Recover an edit when the journal and topics share a checkout

An edit has to survive a lost reply, a disk conflict and a restore with
the old checkout out of reach. Run the exercise below on the release you
intend to install. It uses the normal production application, a journal
and two fictional topics in one temporary repository. Later steps add
unbound pages and four pages about people, organizations and projects.
No live service or owner settings are needed.

## Repeat the exercise

Build `pnpm build` on a build host after `pnpm install --frozen-lockfile`.
Bring back the whole `dist` directory. Use the same source revision and
lockfile for the test, including the operator scripts outside the bundle.
The tested environment uses a merged-`/usr` Linux layout, Bubblewrap,
Node 22, PostgreSQL 18, Git, the installed `playwright-core` dependency
and Google Chrome at `/usr/bin/google-chrome`. Run as an ordinary user
from the checkout root with the installed Node executable and the
system PostgreSQL utilities on the path.

```bash
bash tests/installed-release/trial.sh
```

The [driver](../tests/installed-release/trial.sh) prints a fresh private
directory. The [JavaScript check](../tests/installed-release/check.mjs)
uses the project's TypeScript compiler to check each rehearsal module
before allocating the databases. Keep running `pnpm typecheck` for the
application. The driver starts a socket-only PostgreSQL cluster inside
separate network, process and IPC namespaces. The application sees the selected
release files, a fresh home and a generated test token. The test runs
migrations on one new database. The database owner has no superuser,
role creation, database creation or row-security bypass privileges.
The fixture administrator provisions the empty databases and reads
the cluster identity. Background jobs are disabled. A separate worker
exercise runs the reservation script explicitly. Chrome uses disposable
profiles.

Keep the printed directory while investigating a failure. Check the exit
code and `evidence/status.json` together. The file is written only after
all assertions. The application logs, screenshots, conflict copies,
temporary databases and captured sets stay in that directory. The script
stops its own cluster on exit. Remove only that test directory after
checking the evidence.

## What a pass proves

[The operator exercise](../tests/installed-release/exercise.mjs) and
[the browser checks](../tests/installed-release/browser.mjs) use real
application routes and server functions.

1. Seed sparse history, a large nested topic, an unrelated file and index
   entry, an ordinary SQL page and a brief. Activate the journal. Verify
   the scheduled command's dated set by restoring it with the source
   database disconnected and the source checkout moved aside. Refuse
   partial enrollment, then activate both inspected topics.
2. Remove each private marker temporarily and then both. Wait for both
   the Notes route and the editor's head read after focus. Check the
   same CodeMirror view, the draft text, the missing destinations, the
   scoped graph and the healthy edits. Confirm a refused save blocks
   navigation and can be retried after recovery. The Connections panel
   starts with links in both directions and one unwritten target. Check
   that all three lists clear for a disconnected editor and return on
   recovery. On the SQL page, keep the genuinely unwritten target and
   show only the healthy links. Repeat after starting with settings
   missing for either or both groups.
3. Drop twelve browser responses after the actual save. For each writer,
   try an explicit retry and a focus refresh with unchanged text, undo
   and newer typing. A retry sends the identical request. Later typing
   or an undo creates a separate edit. Inspect the SQL versions and API
   text after every case.
4. Run the installed author commands outside the checkout. Claim a topic,
   review the CRLF file, import exactly the acknowledged bytes and repeat
   that command. Check the published head in Notes, the API and the CLI.
   Preserve a conflicting web draft and disk draft separately. Change a
   nested file at the displacement boundary, refuse a stale resolution
   and recover both drafts with a fresh inspection.
5. Leave a weekly edit claimed with unpublished text. Run the scheduled
   command, restore elsewhere and replay the earlier import receipt.
   Reverse only topics and check the stale writer refuses. Save a new SQL
   topic version and a new Git journal version. Capture again and restore
   those later edits. During these checks the previous source databases
   refuse connections and their checkout paths remain absent.

This tests the scheduled **command**. Timer dispatch, an operating system
outage and undelivered keystrokes in an external editor are outside the
exercise. Losing a browser response here is deliberate. The real
interrupted writes and rebuilds are tested separately in the
[installed writer suite](../tests/installed-topic-writer/interruptions.test.ts)
and [dated vault suite](../tests/dated-writer/vault.test.ts).

## Operator recovery

Before changing ownership, stop application clients, workers and external
edits. Preserve drafts, including browser text that has never reached
disk. Reconcile the current journal, take a backup and prove the restore
on a fresh pair of destinations. Follow the [installation contract](installed-topic-writer.md#installation-contract).
Confirm the full inspected inventory and pin. If inspection changes,
review it again. Start the matching release with both settings groups
only after verifying the active controls and files.

If one writer is unavailable, keep that editor open. Check the matching
settings, checkout, marker and guards. Do not create a replacement page.
For an interrupted disk save use [file recovery](installed-topic-writer.md#drafts-sessions-and-recovery)
before any new [reviewed import](lor-topic.md). Keep displaced copies
until their contents have been compared. If a complete set is needed,
[restore and validate it offline](page-backup.md). Start with new
destinations after a failed restore. Keep the suspect set for inspection.

To return topics to SQL, drain clients again and finish or preserve all
open edits. Resolve topic drafts, release sessions and reconcile. Run
the [topic operator](installed-topic-writer.md#low-level-commands-and-tests)
with `reverse` and the original database, checkout and prefix. Verify the
inactive control and latest SQL rows. Keep the journal active. Use
`LOR_TOPIC_MODE=off` with its matching repository and prefix in the
settings shared by the app and backup. Restart and check a subsequent
SQL edit and a journal save. Take another complete backup and verify
the restore before declaring recovery. The frozen topic files will
still show the last Git version. Replaying them over the newer SQL edit
would lose work.

## Reviewed additions on the same release

The driver also runs [admission checks](../tests/installed-release/admission.mjs)
against the compiled app. It keeps the earlier dated and matched-format-1 trials.
It then reviews one existing project note while leaving its SQL neighbor alone,
rejects exclusions and a stale review, kills the operator after reservation and
after ref publication, and resumes in a fresh process. Pending backup refuses.
Full SQL page/history rows, microsecond provenance, original enrollment, journal
marker and operational bindings must survive the transition unchanged.

The admitted note uses the same production browser checks as the original topic:
retained CodeMirror drafts, verified authored paths, links and graph, marker
outages, conflict with a working file, and twelve lost-reply cases. Cold starts
remove the marker or one setting at a time. The unselected neighbor remains
editable. A deleted membership row cannot expose or recreate the admitted note.
The journal, bound project and guidance keep their separate authority.

The installed helper claims, reviews and imports the admitted file outside the
checkout. Replaying its acknowledged command must return the receipt without
adding a version. A disk race retains both drafts and refuses a stale resolution.
Once a later race changes the saved bytes, the old helper command must refuse.
The rehearsal reviews the newer file before capturing its recovery receipt.
The scheduled command captures the expanded group, an open topic session, an
unused file, empty directories and an unpublished journal draft. Restore and
validate run with both source SQL and source files unavailable. Every SQL table,
including generated columns and receipts, is compared before opening writers.
The relocated copy admits a second disjoint list, preserves and releases the
held topic draft, reverses the entire topic group, and accepts later SQL and
journal edits. Another source-denied restore must retain those newer edits and
the frozen files separately.

Select a fresh short disk-backed `TMPDIR` when `/tmp` lacks capacity. The driver
uses it for its private cluster and evidence; it still mounts a separate empty
`/tmp` inside the sandbox. `evidence/inputs.json` records the SHA-256 of every
source, rehearsal and compiled file, aggregate fingerprints, and actual runtime
versions. `evidence/status.json` records phase results and elapsed times. Neither
file includes a page body or host configuration. Date identities are derived
once per run and passed to the browser; fixed old dates are provenance fixtures.

## A contact merge while a save is waiting for SQL

Run the same command. The [linked note exercise](../tests/installed-release/subjects.mjs)
starts on the expanded publisher. It checks the two distinct review
commands and confirmations, kills the process after a reservation, and
checks cancellation and backup. A new review covers a person, an
organization and two projects. Stop after publication and recover with
the same approval. Compare the original versions and attachments.

Look at the compiled People and project screens with storage available
and again when the marker is missing. The worker, contact reply, project
card and duplicate create error must withhold the unavailable note.
Keep another task, a SQL neighbor and a journal page usable. The phone
check sends synthetic requests to the loopback capture handler and
replays the same receipt. No device or delivery service participates.
In the editor, make a second change during an outage. Recover that
latest text and edit it again. The report records the save request
durations in milliseconds for both the linked note and the journal.

The [worker check](../tests/installed-release/ticket.mjs) queues a
fictional task through the CLI and runs `runner/work.sh`. Its final
`t3 thread start` command resolves to a [local stand-in](../tests/installed-release/worker.mjs).
The stand-in reads the posted instructions, runs the real CLI to claim
the work, reads the standing role and requests context. For a required
missing note it expects an operator diagnostic and empty standard output.
It returns the task for attention and checks that the queue is empty.
There is no service timer, external thread, model call or outbound message.

The exercise changes a label, merges an organization into one with its
own page, archives one project and deletes another. Interrupt a text save
after the ref update. Transfer the first contact to a new one before that
save reaches SQL. Capture [matched format 3](topic-admission-backup.md#restore-a-contact-or-project-note)
with the scheduled command. The [first restore](../tests/installed-release/linked-recovery.mjs)
checks every table with the original sources unavailable. It also checks
the waiting task, both drafts and the original link transition. Reuse of
a subject UUID with a different creation time must fail validation.
Replay the save, refuse a changed request with that operation ID, then
save again and check which contact now has the note. The second restore
checks another transfer, a newer SQL edit and a journal edit after
reversal. The frozen topic files and the current SQL text must differ.

Follow the [operator instructions](subject-notes.md#review-and-reserve-a-linked-note)
on the actual installation. A rehearsal approval belongs only to its
disposable checkout. Keep all rehearsal files private.

## Check a message after restoring an older backup

The same run now takes two extra format-3 matched sets, one before
and one after two fictional Assistant sends. A separate executable
records both invocations. The second observation fails after the
command succeeds. After the server restarts, repeating either original
request and checking both IDs must leave the invocation count at two.

`deliveryRestore-earlier` restores with neither attempt recorded.
`deliveryRestore-later` restores one accepted observation and two
attempts. The original cluster and vault are unavailable in each case.
Neither Check can call the command. The earlier copy must say uncertain
twice. The later one must return the original receipt once and leave
the second attempt uncertain. In both copies, replaying the phone Note
returns its original receipt and an out-of-date work decision still
fails. Compare the full table inventory before and after those reads.

For lost responses, draft edits and mixed versions in the actual web
and phone composers, run [the delivery trial](assistant-delivery-trial.md).

## Database regressions

For the accompanying database checks, use only the explicitly assigned, migrated
source, recovery and backup test URLs, a fresh private `HOME` and disk `TMPDIR`,
Node 22 and PostgreSQL 18. Export `LOR_ENV_FILE=/dev/null`, `LOR_NO_JOBS=1` and
`LOR_TEST_SKIP_BOOT=1`. Set the `DATABASE_URL`, `LOR_TEST_DATABASE_URL`, topic,
dated and archive source/target variables to their distinct disposable databases,
with `LOR_BACKUP_TARGET_URL` and `LOR_DATED_BACKUP_URL` on the spare. Run serially
inside a network namespace with only the assigned Unix socket available.

The release driver mounts a fresh private `/dev`. A filesystem sandbox for these
separate suites must do the same (`bwrap --dev /dev`). Git opens `/dev/null` for
reading and writing even when application inputs are read-only. Bind a new
mode-0700 disk directory at `/tmp` inside that namespace. The mixed recovery
fixture accepts only its own `/tmp/lor-mixed-trial-*` roots. Give Vite its own
writable cache directories if the dependency tree is read-only.

```bash
node node_modules/typescript/bin/tsc --noEmit
node node_modules/vitest/vitest.mjs run --config vitest.installed-topic-writer.config.ts
node node_modules/vitest/vitest.mjs run --config vitest.page-archive.config.ts
node node_modules/vitest/vitest.mjs run --config vitest.installed-page-serving.config.ts
node node_modules/vitest/vitest.mjs run --config vitest.topic-writer.config.ts
node node_modules/vitest/vitest.mjs run --config vitest.dated-writer.config.ts
node node_modules/vitest/vitest.mjs run --config vitest.mixed-page-writer.config.ts
TMPDIR=/tmp node node_modules/vitest/vitest.mjs run --config vitest.mixed-page-recovery.config.ts
node node_modules/vitest/vitest.mjs run --config vitest.page-backup.config.ts
node node_modules/vitest/vitest.mjs run --config vitest.page-archive.config.ts
node node_modules/vitest/vitest.mjs run --config vitest.topic-memory.config.ts
node node_modules/vitest/vitest.mjs run --config vitest.config.ts --no-file-parallelism
```

The archive regression immediately follows each backup-producing installed or
backup suite. No test here runs the real timer, installs a release, alters a live
setting or checks OS permissions beyond the isolated fixture. Initial authoring
exclusions, explicit purposes and operator drain remain required. Before a live
addition, follow [review and reserve](topic-admission.md#review-and-reserve).
Preserve a pending approval and use [resume or cancellation](topic-admission.md#resume-cancel-and-recover-a-file-race).
For recovery use [offline verify, restore and validate](page-backup.md#offline-commands),
then inspect drafts and sessions before reconciling or reversing. Never replay
inactive Git over newer SQL. Older binaries cannot read expanded ownership.
