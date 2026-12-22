---
schema: atelier.item
schema_version: 3
id: lor-s1cj
title: Prove the shipped editor, worker context and restore agree after a merge
status: in_review
mission: lor-lg93
labels: []
priority: medium
blocked_by:
- lor-6t5f
- lor-w0fa
- lor-zhbr
- lor-yjyb
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T12:30:47.176Z
---

## Goal

Enable the reviewed operation on the complete tree after checking
the [mission outcome](../../missions/lor-lg93/mission.md#outcome)
against a production build and synthetic data.

## Ready for review

- [x] Remove remaining temporary refusals only where the complete
  contracts apply. Check production startup, settings, older upgrades,
  pending reservations, cancellation and unchanged ordinary behavior.
  Record exact build and runtime revisions and leave a repeatable
  isolated exercise.
- [x] Use the production editor, author commands, API, CLI and actual
  operational functions for a person, an organization and two projects.
  Verify the two merge outcomes, archive, delete, renamed labels, latest
  draft, cold and warm omissions, task context and neighboring SQL
  controls. Include a real process loss after publication and exact replay.
- [x] Restore scheduled-command output with both sources unavailable,
  compare every retained original version, link, task, waiting relation,
  draft, session and receipt, and reject a conflicting UUID. Repeat
  after reversal plus newer SQL edits. State exactly which jobs and
  network boundaries were exercised.
- [x] Run typecheck, pure, writer, operation, serving, memory, recovery
  and archive checks. Document the operator drain, verification, release,
  recovery and refusal steps. Fix material failures in their owning scope
  before relying on the integrated result.
- [x] Check the posted worker command, card and person responses,
  and duplicate create errors for a unique withheld test slug and
  body. Prove unrelated operational results survive the same outage.

## Scope

Use a fresh, isolated production build made off-host from public
source. No real contact sync, work dispatch, device interaction, live
activation, credentials or private data.

## Report

When two contacts merge during a save, the restored note follows
the survivor. If the survivor already owns a page, the other note
keeps its text and loses its attachment. The [operator guide](../../../docs/subject-notes.md#review-and-reserve-a-linked-note)
covers the separate review, confirmation, drain and return to service.

The [compiled exercise](../../../tests/installed-release/subjects.mjs)
killed the process after reservation, cancelled that review and
restored the ability to back up. It killed another process after
publication and resumed exactly once. All 61 existing version
rows survived the four additions. The People screen, project card,
duplicate create response and worker withheld the unavailable note.
A second task, the journal, a neighboring SQL page and phone capture
kept working.
Retrying the save kept the latest draft for another edit. The linked
note save requests took 1,023 and 994 ms once storage returned.
The journal requests took 243 and 400 ms in the same run.

The [two restores](../../../tests/installed-release/linked-recovery.mjs)
ran with both original sources unavailable. The first compared
38 tables, 22 pages and 67 versions, including the
unprojected save, waiting task, drafts, session and receipts. It
refused a reused contact ID with a different creation time. Replaying
the same save returned one new version and another edit stayed
with the survivor. Reusing the operation ID with other text failed.
After reversal the second copy retained a later transfer and new SQL
and journal edits across 38 tables, 22 pages and 71 versions.

A review of the previous backup change found that an ordinary
unbound addition could be mistaken for a contact's page during
historical replay. A failing example now passes. Each transition
pins the number of settled or cancelled admissions at that point.
An ordinary page that really joined later is still valid.

The [worker fixture](../../../tests/installed-release/worker.mjs)
ran the posted claim and context commands from `runner/work.sh`.
The unavailable required note produced empty stdout and an operator
diagnostic. Only the local stand-in handled `t3 thread start`.
The scheduled backup command, loopback app and capture handler
ran on synthetic data with jobs off and networking isolated. No
timer, device, real dispatch or delivery was exercised.

### Repeat the checks

Use the [release instructions](../../../docs/installed-page-release.md#a-contact-merge-while-a-save-is-waiting-for-sql)
and `bash tests/installed-release/trial.sh`. Build inputs at
`de8f206baab4b88e7617413849187d950ad72627` ran on a separate
Linux host with `pnpm install --prefer-offline --frozen-lockfile`
and `pnpm build`. The later changes through
`7af49a84871e0403c0a0b4a007cb61da4ad613d2` only affect the
exercise and documentation. The release runner now checks its
JavaScript modules first. The browser cleanup also leaves a caller's
pre-existing outage in place for the worker check. A recent journal
save can amend an editor version. The test now uses both save times
and compares all retained rows. Six boundary cases and 18 refusals
covered elapsed time, annotations, source and changed older text.
Here the first journal retry amended its head and the linked note
created a version. The count in a later run can vary with save times.

The run used Node 22.20.0, PostgreSQL 18.7 and Chrome 155.0.8059.39.
All 37 phases passed. The SHA-256 digests below identify the two
archives and the three file lists checked before, inside and after
the run.

- Source archive `df8bdeb2da0ec7758cbbd113557d8ffd9be4aaf56e44447dfc46cab93cd50343`
- Distribution archive `1520630bb244938cba20629cc9cd8f04d8236e4deb3feaa6b90067a021e9dd6a`
- 315 source files `f2b600ef5d25d40a525b4522403c07daa219e0e03ed9b70b54340f34ceb7c400`
- 14 exercise files `bfa10e22d30cf13d3205bf1407ff7f51b376f1d6273298b6daefc492a6ad666d`
- 75 distribution files `1775756ee8dd9e2abd1004d39d1b60617cb55fc95f7fe5a4cc0c6aaebc85f3c7`

TypeScript passed. Serial checks passed for pure (483), serving
(132), installed topic writer (237), topic (27), dated (110),
mixed (37), mixed recovery (1), memory (21), backup (109) and
operations (329). All 34 archive checks ran immediately after
each of the installed writer and backup suites. The phone checks
passed in four groups of 47, 11, 3 and 49. The disposable databases
retained all 22 migrations.
