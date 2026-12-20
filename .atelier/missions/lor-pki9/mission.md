---
schema: atelier.mission
schema_version: 3
id: lor-pki9
title: Publish existing topic pages as editable Markdown beside the journal
status: done
labels: []
lead: mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
planners:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
created_at: 2026-12-20T04:30:00.340Z
---

## Why

An author should be able to edit a topic in a Markdown editor, keep an
unfinished draft there, and still see the latest published text on another
screen. [The coexistence trial](../lor-kpru/mission.md#result) did that
only in a disposable database. A server without the right settings, or a
restore with just one of the two Git histories, could still lose an edit.

## Outcome

An operator confirms the complete inspected list of existing, unbound,
non-digest topics in the journal's checkout. A subset must refuse. Git owns their published text and
history. Notes, file edits, the API and the CLI share those versions.
An operator can restore both histories, or return just the latest topics
to SQL, without resetting the journal or granting a new assistant role.

## Success criteria

- Run the installed-topic tests against an ordinary local database and
  a journal in the same checkout. Inspect, activate, edit, stop at the
  publication boundaries, reopen and reverse. Compare every retained
  version and receipt. Preserve unrelated files, refs and index entries.
- Run the serving tests in fresh processes. Open Notes during each
  single outage and both together. Keep a typed draft and a separate
  disk edit, refuse conflicting saves and keep healthy pages usable.
  Verify the first mixed read after two interrupted publications and
  a lost-reply retry through normal clients.
- Run the scheduled backup command before and after topic reversal.
  Restore from the captured files with neither source available.
  Compare both groups, drafts, sessions and unrelated SQL. Prove that
  omissions and mismatches fail before rotation or serving.
- In a production build on synthetic data, complete the
  [owner exercise](../../items/lor-b29s/item.md). Record the actual
  versions, drafts and limits, including what the operator must do
  after a refusal. Run the existing writer, archive, memory and pure
  tests and typecheck on the integrated tree.

## Scope

The [installation](../../items/lor-zxxk/item.md) is the prerequisite.
[Serving](../../items/lor-jly1/item.md), [scheduled recovery](../../items/lor-uwx6/item.md)
and [file commands](../../items/lor-6h1r/item.md) can then proceed
independently. The [shipped application exercise](../../items/lor-b29s/item.md)
joins them. The [decisions](decisions.md#decisions) define the contracts.

New topics, arbitrary notes, digest and subject membership, assistant
guidance, inbox capture, other operational data and morning briefs stay
on their current paths. No sync daemon, automatic file adoption, journal
migration, phone UI or live installation is part of this mission.

## Authority

Use only local synthetic data in isolated test destinations. Build the
production bundle off this host. Never read operator credentials, alter
live services, run real jobs, send messages, push a page ref or use
personal material in a fixture. This work cannot grant new authority
to the assistant. Changes in product direction, credential access,
spending or loss of data require the owner. Keep the old readers and
recovery route working until the replacement is proven.

## Result

An operator can give the full inspected set of existing topics its own
Git history beside the journal. Both use one checkout. The journal keeps
its ref, files and sessions. [Installation](../../items/lor-zxxk/item.md#report)
refused a partial list. [The author command](../../items/lor-6h1r/item.md#report)
bound an import to the reviewed file and returned its receipt on retry.

[Serving](../../items/lor-jly1/item.md#report) and the
[first-read correction](../../items/lor-gcos/item.md#report) kept healthy
pages available when one publisher was offline. The
[production exercise](../../items/lor-b29s/item.md#report) kept separate
browser and disk drafts, cleared stale connections and preserved edits
through twelve lost replies. A damaged database trigger can still block
unrelated writes. [Recovery on a copy](../../items/lor-vvtl/item.md#report)
preserved the mounted text through all four missing-table cases.

[Scheduled recovery](../../items/lor-uwx6/item.md#report) saved both refs,
SQL, working files and recovery state. With both sources absent, the
release exercise restored 36 tables and 21 retained versions. A second
restore after reversal kept the latest SQL topic at version 19 and the
journal at version 18, with 23 retained versions, the weekly draft and
session, and both displaced drafts. The [interruption checks](../../items/lor-6fm8/item.md#report)
also cover two consecutive stopped saves.

The production exercise first ran before the guard change. The four
missing-table browser checks ran separately on a Vite development
server. I then repeated `bash tests/installed-release/trial.sh` with a
production build from `8ef6fec5` and the release scripts at `1d43bb3c`.
The build inputs matched `10ada486`. All 15 phases passed. Only the
durations in the two status reports differed. This rerun did not inject
missing tables into the production build.

The [runbook](../../../docs/installed-page-release.md) uses fictional
data and calls the scheduled command directly. It establishes neither
timer dispatch nor a live installation. Use matching PostgreSQL locales
when restoring generated search columns. The [early refusal](../../items/lor-b4lp/item.md)
is separate work. New topics remain on the ordinary SQL path.

## Plan responses

- 1-iaxr.1: fixed in 86a38108c17217c977ee29bdfd3f82b11b5721d7
- 1-iaxr.2: fixed in 86a38108c17217c977ee29bdfd3f82b11b5721d7
- 1-iaxr.3: fixed in 86a38108c17217c977ee29bdfd3f82b11b5721d7
- 1-iaxr.4: fixed in 86a38108c17217c977ee29bdfd3f82b11b5721d7
- 1-iaxr.5: fixed in 86a38108c17217c977ee29bdfd3f82b11b5721d7
- 1-rl6l.1: fixed in 86a38108c17217c977ee29bdfd3f82b11b5721d7
- 1-rl6l.2: fixed in 86a38108c17217c977ee29bdfd3f82b11b5721d7
- 1-rl6l.3: fixed in 86a38108c17217c977ee29bdfd3f82b11b5721d7

## Authorization

- Go-ahead from human for the plan at aba1b10e17de6fdf6ac289ae1213f9e81ebb1909, relayed by mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2, 2026-12-20T04:53:41.819Z: just implement the thing.
