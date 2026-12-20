---
schema: atelier.item
schema_version: 3
id: lor-b29s
title: Prove the shipped Notes editor and scheduled recovery against one two-group installation
status: changes_requested
mission: lor-pki9
labels: []
priority: medium
blocked_by:
- lor-jly1
- lor-uwx6
- lor-6h1r
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T04:35:51.775Z
---

## Goal

An ordinary owner can complete one topic edit, survive a second failed
save, and recover the two histories from the same release.

## Ready for review

- [x] Use the normal production build on an isolated service with jobs off,
  an ordinary owner and one synthetic checkout. Start with a populated
  journal, verify a pre-adoption backup restores, adopt topics via the
  documented commands and restart. Record the release and exact recipe.
- [x] Open a topic and a dated note in the browser. Verify the destinations,
  publish one disk edit and confirm the new head in Notes, API and CLI.
  Keep another disk draft during a conflicting web save. Exercise lost
  reply and same-ID retry, undo and continued typing. Count actual versions.
- [x] Disconnect each group and then both. Wait for the route and editor
  head reads to settle after focus. Check the same editor and unsaved
  bytes, omission of stale connections, history and graph, safe navigation,
  unaffected saves and recovery. Repeat cold with missing settings.
- [x] Run the scheduled command and restore to empty destinations with the
  originals inaccessible. Reopen, retry a receipt, reverse topics, reject
  a stale writer, then save in both groups. Preserve the latest SQL edit
  on a second restore. Check the journal draft, session, guards, helper,
  unrelated rows, index and ordinary dated-only service.
- [x] Record counts, the regression commands from the mission, failures and
  limits. Distinguish browser, operator, integration and simulated checks.
  Leave a tested recovery and rollback procedure before operator adoption.
- [x] Use a single checkout. Disconnect one marker at a time and then
  both as specified in [decisions](../../missions/lor-pki9/decisions.md#installation-and-serving-boundaries).
  Confirm the full eligible set and refuse a subset. Exercise file
  recovery after a racing save. Restore Git exclusion, verify the
  relocated inactive control and use one off-mode settings file for
  serving and scheduled recovery after reversal.

## Scope

Own the integrated synthetic harness, evidence summary and release
runbook. Keep fixtures and credentials outside tracked files. Use boat
for the production build. Keep normal serving and scheduled command paths
intact. A product defect must be fixed and tested before claiming success.

## Report

An author can recover the last edit from the shipped application after
losing both original stores. The [repeatable exercise and operator
procedure](../../../docs/installed-page-release.md) use the release at
`134fd33084b2` with `e8d7575e` and `d388d361`. I built the
production application on boat with the frozen lockfile and verified
the returned archive's SHA-256 against
`bcf964e955a61c9d861ef3733f8a7eddcdc428567e3bd1f540b0c9d8951d4aca`.
No build inputs changed between these commits.

### Results on fictional data

The production launcher reported success before its primary port was
bound. A refused connection on the first read exposed it. With an
occupied port the old launcher announced success and stayed alive.
The launcher now awaits the server's ready promise. A busy primary
exits with failure. Two busy optional listeners logged errors while the
primary still served the expected page.

I ran `bash tests/installed-release/trial.sh` in a separate network with an
ordinary PostgreSQL 18 owner and no real jobs. Journal-only service read
six exact heads through both the API and CLI. Its scheduled backup restored
34 tables, ten pages and sixteen retained version rows. A one-topic subset
refused. Activation installed the complete two-topic inventory in the
same checkout as the journal. The original index and unstaged bytes
matched afterward.

The browser recorded seventeen cases, including twelve dropped responses
after real writes. The two mounted editors survived the individual and
combined marker outages. Each saved version 5 once after recovery.
Healthy pages remained editable. The two groups each reached version 16
through retry and focus with unchanged, undone and newer text. The
twelve cases sent 26 requests. The six explicit retries repeated the
original payload exactly. Three cold starts omitted settings for one
or both groups. The ordinary SQL note remained editable in all three.

After review I ran the full trial again. The Connections panel cleared
incoming links, outgoing links and unwritten targets on each retained
editor during both outages and restored all three lists on reconnect.
On the ordinary page, cold restarts showed just the day, just the topic
or neither in both directions, while retaining one genuinely unwritten
target. The [browser checks](../../../tests/installed-release/browser.mjs)
record the surviving links in `evidence/status.json` under `cold`.

The helper imported CRLF text as topic version 18. A fresh process
replayed the command without another version. Notes, API and CLI saw
the imported text. The browser draft and the conflicting disk edit
survived a refused save. The nested topic race held onto both edits,
rejected a stale resolution and published version 5.

With the source disconnected, the matched set restored 36 tables,
ten pages and 21 retained versions. Replaying the import returned its
receipt. After topic reversal the old handle refused. The latest SQL
topic at version 19 and journal at version 18 survived the second restore
with 23 retained versions. Both copies retained the weekly draft,
session and displaced topic drafts. All eight direct page and history
writes attempted against active guards on the three restores refused.
The client checks ran before the original paths and connections returned.

### Regression checks and limits

With Node 22, jobs off, an empty env file and three dedicated local test
databases, I ran `node node_modules/vitest/vitest.mjs run --maxWorkers=1
--no-file-parallelism --config vitest.<suite>.config.ts` serially. The
837 passing checks were page-backup 49, page-archive 34 immediately after
it, installed-page-serving 37, installed-topic-writer 78, dated-writer
110, mixed-page-writer 37, mixed-page-recovery 1, topic-writer 27,
topic-memory 21 and the default `vitest.config.ts` 443. TypeScript
(`tsc --noEmit`), shell and JavaScript syntax and whitespace checks passed.
I confirmed the old Playwright runner can find Chromium through the
CommonJS or ESM entry. The dated-only result above comes from
`restoreBefore` in this trial's `evidence/status.json`.

The browser loses replies deliberately. The separate interruption tests
exercise the writer boundaries. The file race uses a deterministic hook
and real filesystem writes. These checks run the scheduled command
directly. They do not test timer dispatch, delivery, live deployment
or an external editor that keeps changing files during capture.

### Responses

- 1-u0al.1: fixed in d388d3612f90ffbca933a4f87c4313d1b4a5fd8b
