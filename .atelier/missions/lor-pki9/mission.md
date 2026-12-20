---
schema: atelier.mission
schema_version: 3
id: lor-pki9
title: Publish existing topic pages as editable Markdown beside the journal
status: open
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
