# Recover an edit when the journal and topics share a checkout

An edit has to survive a lost reply, a disk conflict and a restore with
the old checkout out of reach. Run the exercise below on the release you
intend to install. It uses the normal production application, a journal
and two fictional topics in one temporary repository. No live service
or owner settings are needed.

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
directory. It starts a socket-only PostgreSQL cluster inside separate
network, process and IPC namespaces. The application sees the selected
release files, a fresh home and a generated test token. The test runs
migrations on one new database. The database owner has no superuser,
role creation, database creation or row-security bypass privileges.
The fixture administrator provisions the empty databases and reads
the cluster identity. Jobs are disabled. Chrome uses disposable profiles.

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
