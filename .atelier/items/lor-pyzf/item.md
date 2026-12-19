---
schema: atelier.item
schema_version: 3
id: lor-pyzf
title: Review and import one journal file without printing every note
status: approved
mission: lor-wogz
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Ac4a0897e-31af-4b56-83d0-ee4a634df86a
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T23:23:18.019Z
---

## Goal

A person saved a day or week in an ordinary Markdown editor. Let them
see what changed and accept just that file without assembling operator
flags or printing the contents of every other note.

## Ready for review

- [x] Give the local operator a short command. A status list omits bodies,
      diffs, titles and machine paths. Review shows just the requested
      note's relative path, base, escaped changes and exact import command.
      Keep the display faithful for CRLF, a missing newline and Unicode.
- [x] Reuse the dated writer and its file checks. Import only after the
      operator supplies the reviewed base and digest. Detect a changed file,
      a stale version, a missing file, pending recovery and a repeated
      import. Preserve another page's drafts, all prior versions and the index.
- [x] Cover both an ordinary editor save and a claimed session. Document
      saving and closing the editor and how to resume a clean session.
      Do not let the helper enable the writer, resolve a displaced file
      or assume that a disconnected editor closed.
- [x] Use synthetic repositories and a disposable socket database. Check the
      actual command, disabled and reversed modes, output privacy, tests,
      typecheck and repository checks. Document safe local setup and removal.

## Scope

A local command over the existing dated operator API. No new HTTP surface,
background jobs, changes to the thin client or changes to enrollment,
deployment or writer semantics. A source checkout cannot implicitly read
the operator's configuration or run against a serving database.

## Report

The operator can review one saved day or week and import its exact reviewed
bytes with one printed command. `scripts/lor-journal.mjs` is the local
launcher. `scripts/lor-journal.ts` reuses `datedFileStatus`, `DatedWriter` and
`createDatedFiles`. The writer and the command share the existing SQL
guard check in `scripts/page-writer-core.ts`. No package, serving, activation,
thin-client or existing runbook changes are included.

Status prints slugs, bases, file states and claimed/unclaimed ownership.
Review prints only the selected relative file, base, digest and escaped line
comparison, followed by an import command pinned to those bytes and version.
JSON line strings retain CRLF, final-newline absence, BOMs and Unicode while
escaping terminal and invisible format controls. The command shell-quotes
test paths, including apostrophes and shell substitutions. Raw writer/OS
diagnostics and page bodies never leak through error handling.

An installed symlink reads the one normal env file as data, with ordinary
environment overrides, and uses the serving `LOR_DATED_MODE=git`, repository,
prefix and local socket URL. Direct source use requires an explicit temporary
synthetic JSON configuration and matching disposable `_test` database URLs,
with env loading, jobs and boot disabled. No helper was installed on this
host; the installed dispatch was exercised through a temporary fixture
symlink and fictional normal env file.

Status and review hold the publisher's advisory lock in a read-only SQL
transaction, check the four triggers, installation and revision and never open the
writer. Known prepared/published or unresolved file work refuses with the
existing runbook as the next step. Retained historical draft files remain
intact and do not falsely block later commands. Mutations use the existing
writer and stable import IDs derived from slug/base/digest. The writer
rechecks the version and saved digest under its own lock. It retains the
prior version, records file provenance, releases an owned session after
import and detects repeats. Clean session resume/release adds no page
version. Saving and closing the editor is explicit; disconnection never
implies that an unsaved buffer disappeared.

Validation passed serially using only the supplied pre-migrated source
socket database and temporary synthetic repositories/configurations. No
migrations, restore database, live services, owner's files or heavy build
were used. The exact command forms were:

```sh
LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1 LOR_TEST_SKIP_BOOT=1 \
  PGHOST="$JOURNAL_TEST_PGHOST" \
  DATABASE_URL="$JOURNAL_TEST_DATABASE_URL" \
  LOR_TEST_DATABASE_URL="$JOURNAL_TEST_DATABASE_URL" \
  pnpm exec vitest run --config vitest.dated-writer.config.ts tests/dated-writer/journal.test.ts
pnpm typecheck
node --check scripts/lor-journal.mjs
atelier check
git diff --cached --check
```

The two `JOURNAL_TEST_*` placeholders above refer to the assigned source
socket and URL; ephemeral machine paths are deliberately not committed.
The focused suite passed all 11 tests. It runs the actual launcher and both
printed command forms, checks disabled/unenrolled/reversed state, ordinary
rename saves, owned weekly saves, repeated import, stale base, changed bytes,
missing/invalid UTF-8 files, unsafe links, unseen dates and malformed flags.
It reconstructs both diff sides exactly, verifies privacy and stable
inspection evidence, and preserves another note's draft, retained versions,
unrelated working files and the index. Faults after the durable journal,
after the ref and during displacement prove helper commands do not reconcile
or discard recovery state. Typecheck, launcher syntax, Atelier records and
the staged whitespace check passed.

Trade-offs: the shared status capture reads dated/recovery bytes in memory,
but only the selected review is rendered. Inspection checks synchronized
installation metadata; the existing writer remains the full mutation
authority. Explicit import/claim/release open it after the read-only
precheck, so its normal reconciliation can run if a concurrent publisher
starts between those steps. The helper adds no second publication protocol
and cannot resolve conflicting displaced bytes. Unsaved editor buffers are
outside filesystem guarantees. The [first review](reviews/1-udt7.md) found that a
partially restored installation could pass inspection with a disabled
trigger. The new test first reproduced the false success. Both status
and review now refuse it without printing a body or changing the store.
The installed-command test also imports changed bytes starting with only
a temporary home and executable path, then checks the second version,
its exact body and refusal after reversal.
