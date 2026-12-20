---
schema: atelier.item
schema_version: 3
id: lor-y3j5
title: Review and import a selected note without enrolling its neighbors
status: in_review
mission: lor-ovu6
labels: []
priority: medium
blocked_by:
- lor-prmg
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Ae6aac29b-f6db-41c7-8aba-ba1ceada4095
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T08:29:37.733Z
---

## Goal

Review an admitted note from a text editor outside the checkout. Keep its
newer bytes safe when approval is stale, a session remains open or the
previous command lost its reply.

## Ready for review

- [x] Replace the interim helper refusal using the publisher's shared
  membership and path functions. Confirm that a review names a nested
  addition under authored while an older topic keeps its original location.
  Check cancellation and stale resume remain operator decisions.
- [x] Use the installed helper from an unrelated directory. Show status,
  review, exact acknowledged import, claim and release on a nested
  addition. Keep prior commands and receipt replay valid for original
  topics.
- [x] Bind approval to the page, installation, current version and exact
  saved bytes. Test an interrupted reply, a conflicting browser edit,
  changed file, foreign session, unsafe path, unapproved sibling, pending
  ownership and reversal.
- [x] Preserve Unicode and line endings and avoid printing unrelated text,
  paths or credentials. Document recovery with an executable fictional
  example. Repeat the journal helper regression and typecheck.

## Scope

Own the author command, its tests and runbook. File commands can update
only an existing member. Keep the operator's admission and published
history checks separate.

## Report

An author can now review, claim, release and import a saved admitted note
through the installed `lor-topic` command from an unrelated directory.
An unapproved neighbor remains in SQL. Saving its file beside an enrolled
note grants no membership or authority.

### Change

`0d8faae714e36a181ae13eb3c202f577f2cb6356` replaces the helper's interim
format refusal with `discoverTopicEvidence` under the topic lock. Pending
admission refuses before observation can advance publication metadata.
Completed and cancelled format 3 installations use the normal verified
installed API. Syntax uses `validInstalledTopicSlug`; the selected file must
match the shared `topicPath`. An admitted `projects/maps/observatory` reviews
as `Wiki/authored/projects/maps/observatory.md`. Original topic paths,
acknowledgements, saved commands and receipt replay keep their existing format.

`tests/installed-topic-writer/helper-admission.test.ts` adds 14 cases using
temporary installed launchers, private homes and an unrelated working directory.
They cover exact Unicode and CRLF bytes, omitted private context, lost replies,
another admission after an import, changed target flags, foreign installation
and session, a racing editor, competing browser publication, missing/invalid
files, symlinks and hard links, unapproved siblings, and reversal with newer SQL
and journal edits. Five interrupted admission boundaries compare SQL history,
control and evidence, refs, markers, working files, private recovery files,
the index and journal before and after refused helper commands. Only the exact
operator resume completes them. Cancellation remains an operator action.

The only shared-test edit replaces the author refusal assertion in the
pending/settled/cancelled interim test. Its surrounding app and backup blocks
remain unchanged. `vitest.topic-helper.config.ts` includes the separate new
file. `docs/lor-topic.md` explains admitted paths and contains a fictional
recovery example. Its existing `files-status`, `resolve-files` and `reconcile`
commands are exercised outside the checkout before importing a retained draft.
No operator syntax changed; the coordinating lead received the command summary
before submission.

### Evidence

All checks used the supplied exclusive PG18 socket and pre-migrated synthetic
databases, fresh private test homes, the specified Node 22 and PostgreSQL 18
PATH, and disabled env loading, jobs and boot. Tests ran serially. Archive
tests followed the backup-producing installed suite immediately.

| Check | Result |
| --- | --- |
| Original author helper | 16 tests passed |
| Admitted-note author helper | 14 tests passed |
| Installed writer, admission and interruption regressions | 124 tests passed |
| Archive immediately afterward | 34 tests passed |
| Journal helper regression | 11 tests passed |
| Final TypeScript check | Passed |
| Intended staged diff, whitespace and Atelier records | Checked |

The original helper file passed in the initial helper-config run. The new
file passed its final focused run after its history assertions were separated
from application serving policy. Those assertions inspect the synthetic SQL
projection directly. These are 199 passing tests across the named files.

To repeat, supply the exclusive `PGHOST`, `NODE_BIN` and `PG_BIN` from the
synthetic test setup, then run from the checkout:

```bash
check_home=$(mktemp -d)
trap 'rm -rf "$check_home"' EXIT
export HOME="$check_home" PATH="$NODE_BIN:$PG_BIN:/usr/bin:/bin"
export LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1
export DATABASE_URL="postgres:///wiki_catalog_source_test?host=$PGHOST"
export LOR_TEST_DATABASE_URL="$DATABASE_URL" LOR_TOPIC_SOURCE_URL="$DATABASE_URL"
export LOR_DATED_SOURCE_URL="$DATABASE_URL" LOR_ARCHIVE_SOURCE_URL="$DATABASE_URL"
export LOR_TOPIC_TARGET_URL="postgres:///wiki_catalog_recovery_test?host=$PGHOST"
export LOR_DATED_TARGET_URL="$LOR_TOPIC_TARGET_URL" LOR_ARCHIVE_TARGET_URL="$LOR_TOPIC_TARGET_URL"
export LOR_BACKUP_TARGET_URL="postgres:///wiki_catalog_backup_test?host=$PGHOST"
export LOR_DATED_BACKUP_URL="$LOR_BACKUP_TARGET_URL"
export PGHOST
node node_modules/vitest/vitest.mjs run --config vitest.topic-helper.config.ts
node node_modules/vitest/vitest.mjs run --config vitest.installed-topic-writer.config.ts tests/installed-topic-writer/admission.test.ts tests/installed-topic-writer/writer.test.ts tests/installed-topic-writer/interruptions.test.ts
node node_modules/vitest/vitest.mjs run --config vitest.page-archive.config.ts
node node_modules/vitest/vitest.mjs run --config vitest.dated-writer.config.ts tests/dated-writer/journal.test.ts
node node_modules/typescript/bin/tsc --noEmit
```

### Limits and handoff

This change has no application or backup implementation changes. Their interim
format 3 gates remain for their owning items. The shared intermediate warning
in `docs/topic-admission.md` was left to the coordinating lead when assembling
the dependents. The production build, release exercise, live configuration and
data, jobs, devices and deployment were not exercised. Independent review,
merge and push remain with the coordinating lead.
