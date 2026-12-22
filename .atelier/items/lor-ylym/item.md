---
schema: atelier.item
schema_version: 3
id: lor-ylym
title: Recover a reviewed note, an untouched neighbor and a journal draft in the shipped application
status: in_review
mission: lor-ovu6
labels: []
priority: medium
blocked_by:
- lor-quzl
- lor-7c95
- lor-y3j5
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A070a06af-29f3-4ddb-bc49-339f048c43b5
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T08:29:43.403Z
---

## Goal

Prove an author can move, edit and recover selected notes without
interrupting an unrelated page or changing the assistant's authority.
Exercise the shipped application and the scheduled command on one
integrated tree.

## Ready for review

- [x] Record exact build inputs. Rehearse the old installation, a refused
  review, interrupted admission, recovery and a second disjoint addition.
  Preserve the same enrollment, receipts, operational bindings and role
  readers.
- [x] Use the production editor, CLI, API and helper. Check exact versions,
  draft and file races, lost replies, visible paths and connections under
  cold and warm outages. Verify the unselected neighbor remains editable
  and that missing membership cannot recreate a note.
- [x] Capture and recover both the active and reversed group with sources
  unavailable. Verify newer SQL and journal edits after reversal, a held
  session and unused drafts. Compare results with the earlier backup format
  and document the manual steps.
- [x] Run typecheck and the integrated writer, serving, backup, archive,
  memory and pure tests. Record versions, counts and limits with a
  repeatable release command. Update the product contract and operator
  links.

## Scope

Use only fictional fixtures with disabled jobs and blocked external access.
Build off-host. Keep OS permissions, generated pages, real operators and
live cutover out of the exercise. Fix material gaps in the owning item
before relying on a passing rehearsal.

## Report

Selected existing notes now have a compiled application rehearsal covering
admission, editing, interrupted work and recovery beside an untouched SQL
neighbor and an independent journal. Implementation and operator documentation
are in `3e3150513affb7188d0ad6eeb349037f50a20366`. The
[repeatable command](../../../tests/installed-release/trial.sh) passed all
25 phases, retaining the earlier dated and original-topic release trials.

The checkout started clean and detached at published integration base
`24c8db6f7ac33eadeda4c4870c827460c16ed910`. Application, operator, CLI, schema,
package, lockfile and build configuration inputs match
`8f5953785db9d6b238358b87fd543c3877addce7`. No production or bundle input changed.
The lead supplied the off-host Node 24 / pnpm 12.11 build and source archive
digest. I verified the compiled archive before extracting it into a new private
release copy, and checked the archive again after the rehearsal.

| Input | SHA-256 |
| --- | --- |
| Supplied source archive | `858524216f3beb10498acf010f7a02be39710dc108b64ccaf10b220dbde995b8` |
| Verified compiled archive | `43e90be27d2bd5a8285a8b1490c1fcbba409c7a9e298bed41e62a5085fc27672` |
| Actual 310 source files | `e4a23a204f5b0e9f2e014228f1d7ccbf3d501a74e2a6e40d3e7acad9b8f46aa6` |
| Actual 6 rehearsal files | `34fbfc170721d97fb204ce889bd0350c71ddd5a6c26a40c8fa3882ce9edf066f` |
| Actual 74 compiled files | `f6e78a9cd3a6fcec91f764bba3828af3ef60cd99f7ec5a2c5ff99eba1f1c0c93` |

The driver writes every file digest and the runtime versions to
`evidence/inputs.json`, and writes `evidence/status.json` only after every
assertion. The successful runtime was Node 22.20.0, PostgreSQL 18.7 and Chrome
155.0.8059.39. It used a fresh socket-only cluster, an ordinary database owner,
private home and disk temporary storage, disabled jobs and env loading, and
separate network, process and IPC namespaces. Fixture date identities are
calculated once per run and passed to the browser.

The added exercise inspects two fictional notes and admits one reviewed list.
It refuses bindings, digest membership, guidance, the inbox, generated text,
an unknown purpose, an occupied destination and stale history without reserving
rows. Real process kills after reservation and ref publication require exact
operator resume. Pending capture and ordinary writes refuse. Full page/history
rows, microseconds, authors, the original enrollment identity and pin, receipts, sessions,
journal marker, unrelated index bytes and operational bindings are preserved.
The digest and task-context readers still use the original guidance.

Five production-browser views compare the original topic, admitted note, SQL
neighbor, bound page and journal. They check exact history, verified relative
paths, historical read-only text and return to the current editor. Original
and admitted runs together cover 24 lost replies, identical explicit retries,
undo and later typing, retained CodeMirror instances and exact drafts, immediate
removal of stale destinations/history, scoped graph and Connections lists,
independent edits and cold marker/settings failures. Deleting membership cannot
expose or recreate the admitted note. API and CLI writes check exact increments,
receipt replay and stale-base refusal. Installed author helpers run outside the
checkout. Browser/file conflicts and publication races retain both drafts and
refuse stale resolution. An old helper command correctly refuses changed bytes;
a fresh review supplies the receipt tested through recovery.

Scheduled capture, offline verification, restore and validation cover the older
dated set, original matched format 1 and expanded matched format 2. The expanded
active restore compares all 38 SQL tables, 16 pages and 49 retained versions,
including generated columns and receipts. It preserves a held topic session,
unpublished journal draft, unused file, empty directory and displaced copies.
Both sources are unavailable. The relocated installation admits a second
disjoint list, preserves and releases the held topic draft, reverses the entire
topic group and accepts later SQL and journal edits. A second source-denied
restore compares 38 tables, 16 pages and 51 versions. Frozen Git never replaces
the newer SQL.

The [release runbook](../../../docs/installed-page-release.md) gives the command,
manual recovery steps and serial regression order. The product spec and operator
links now describe integrated format 3 support. Obsolete interim warnings in
`docs/topic-admission.md`, the installed writer contract and serving contract
are removed. Explicit purposes, reserved families, existing authoring exclusions,
the operator/client drain and the prohibition on older binaries remain required.

TypeScript passed. The serial source checks passed with the same application
inputs on Node 22 and PostgreSQL 18.

| Check | Passed |
| --- | ---: |
| Installed topic writer and immediately following archive | 158 and 34 |
| Installed serving, topic trial and dated writer | 90, 27 and 110 |
| Mixed writer and mixed recovery | 37 and 1 |
| Backup and immediately following archive | 87 and 34 |
| Topic memory and pure tests | 21 and 477 |

The second run started at mixed recovery in a fresh isolated cluster with
private disk storage mounted at `/tmp`. The mixed fixture checks that literal
root. A source archive alone gave the gallery tests no Git revision to stamp.
A local fixture commit in the isolated copy supplied one for the pure run.

The first backup run against a freshly migrated recovery database exposed
a test cleanup bug. PostgreSQL 18 flattens the first pair of month bounds
when it parses its own dump of migration 0005. An exact schema string check
then skipped restoration of the migration journal. Commit `88ddc323` accepts
just the two spellings of that constraint and checks the distinct test
database roles before opening pools. All three databases retained 22 distinct
migration entries after backup, archive and memory. That check used an
isolated copy after the original test cluster exceeded its shutdown deadline.
The copy recovered and shut down cleanly.

This exercises a local release on synthetic data. Hardware, remote storage,
production traffic, actual timers, live enrollment and deployment are outside
the rehearsal. A publisher still needs exclusive access for the reviewed
list. Published files alone cannot recover SQL state, sessions or receipts.
