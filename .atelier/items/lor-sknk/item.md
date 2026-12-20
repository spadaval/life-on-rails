---
schema: atelier.item
schema_version: 3
id: lor-sknk
title: Serve day and week edits through the ordinary clients and prove a reversible switch
status: changes_requested
mission: lor-wogz
labels: []
priority: medium
blocked_by:
- lor-dwp5
- lor-r2pv
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A0e61f4e5-802d-443a-b334-cfbf2a6a389f
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A1cf1dd7e-8efc-4c50-b0c4-e9a0334000d0
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T20:06:53.160Z
---

## Goal

Use the normal clients to work on a day and a week after switching the
originals. Demonstrate recovery before anyone uses the operator command.

## Ready for review

- [x] Wire the explicit dated mode through the shared page and read
      boundaries from lor-r2pv. Check serving startup, direct handlers,
      jobs-off fixtures and the older unconfigured process. No automatic
      enrollment at boot. Verify normal behavior when disabled.
- [x] Exercise the nightly page commands, a day read, a first weekly
      Review save and an edit, Notes, search, history, links, context
      and changes. Compare every consumer and control in decisions.md,
      including untouched brief readers. Show the editing destination.
- [x] Use focused browser tests for Today, Review and Notes. Drive a
      stale version, lost reply, external editing session, blocked save
      and recovery with exact draft preservation. Prove a second edit
      during an unavailable view cannot overwrite earlier work.
- [x] Exercise the complete operating guide on synthetic data. Include
      drain, freeze, restore verification, final delta, app and file
      edits, new dates, interrupted writes, rebuild, fresh backup and
      restore, reversal and a later database edit. Compare counts, bytes,
      ownership, references and controls after each phase.
- [x] Update the product spec, operator settings, CLI and runbook. Check
      disposable launcher isolation. Run unit and database suites,
      focused writer and browser trials, typecheck and repository checks.
      Record production bundle verification separately before adoption.
- [x] Exercise first creates through the real nightly CLI and POST with
      and without an ID, and Review at an ISO week-year boundary. Drop
      replies and retry. Confirm one version and one page per date.
- [x] Keep simultaneous browser and editor drafts across a focus refresh
      and refused save. Test an unavailable dated view alongside a working
      brief and unrelated page. Assert JSON day bytes and trimmed display
      separately. Prove stale commands fail after reversal.

## Scope

Integration and evidence only. No real page contents, host configuration,
outbound delivery, operator activation or changes to unrelated writers.


## Report

Days and weeks now share the explicitly configured Git writer through ordinary
page creates, updates and verified reads. Startup resumes an activated
installation and creates no guards or enrollment. Direct handlers and jobs-off
fixtures use the same boundary. Empty settings on an ordinary installation
preserve SQL behavior. Missing settings on an active installation, partial
configuration, disconnected storage and stale commands after reversal refuse
affected access; briefs and unrelated page commands remain usable.

Today verifies its past-day page separately from its timeline and current
brief. Review keeps its textarea, merge base and original operation ID through
focus, unavailable reads, stale saves and lost replies, including later typing.
Its comparison action recovers a stale draft without reload. Notes retains its
mounted editor when its mixed loader refuses. Imported versions and history
say "the file editor". File refusals keep the browser text and name
`lor-journal review <actual dated slug>`; UI destinations are relative only.
The CLI and POST accept first-create operation IDs, with legacy slug-unique
create behavior preserved. The runbook, product spec, env example and agent
skill document the switch and reversal. Disposable launchers clear dated
settings. No owner installation was activated.

### Validation

All checks run serially with `LOR_ENV_FILE=/dev/null LOR_NO_JOBS=1` and only the
assigned local disposable databases. Socket/repository/evidence locations stay
outside Git. Exact reusable commands:

- `pnpm test:dated-writer`: 71 tests in the full suite. The final focused
  `pnpm exec vitest run --config vitest.dated-writer.config.ts tests/dated-writer/clients.test.ts`
  passes 7 client tests after adding the explicit missing-database refusal
  and a first legacy create through the actual CLI (72 distinct dated cases). Dedicated pre-migrated source, rebuild and
  backup copies; no migrations. Set `DATABASE_URL`, `LOR_TEST_DATABASE_URL`,
  `LOR_DATED_SOURCE_URL`, `LOR_TOPIC_SOURCE_URL` to the source;
  `LOR_DATED_TARGET_URL`, `LOR_TOPIC_TARGET_URL`, `LOR_TOPIC_REBUILD_URL` to the
  rebuild copy; `LOR_DATED_BACKUP_URL` to the third copy; set the assigned
  `PGHOST` and `LOR_TEST_SKIP_BOOT=1`.
- `pnpm test:topic-writer`: 27 tests; `pnpm test:topic-memory`: 21 tests with
  the same dedicated targets, sequentially.
- `pnpm test --maxWorkers=1 --no-file-parallelism`: 425 tests.
- `pnpm typecheck`: passes.
- `pnpm test:db`: 294 tests pass. Use only the separately assigned `life_on_rails_test` socket
  URL for both database variables and its `PGHOST`, with `LOR_TEST_SKIP_BOOT`
  unset and all dated settings empty. Its two Review shape expectations were
  updated to assert ordinary `destination:null` and `unavailable:null`.
- `git diff --check` and `atelier check`.

Real client trials cover the actual nightly CLI on loopback 3983, authenticated
POST/PUT/GET handlers, first-create lost replies with/without operation IDs,
competing creates, day JSON bytes versus trimmed Markdown, first Review save at
an ISO week-year boundary, UI amend/history/revert/take-back, both link
directions, searches, changes and recent context. Boot workers check inactive,
unactivated, active and unconfigured installations with jobs off. The real
adapter/core trials cover the complete documented drain, frozen inventory,
independent restore, final delta, later app/file edits, new dates, interrupted
publication, rebuild, fresh backup/restore, reversal and later SQL edit. They
compare retained rows/provenance, ownership, controls and body/recovery bytes,
along with unrelated refs, index and working files.

Browser setup is `pnpm exec tsx tests/dated-writer/browser-fixture.ts prepare`,
then `LOR_AGENT_TOKEN=synthetic-token pnpm exec tsx tests/dated-writer/browser-fixture.ts serve`
with the printed synthetic repository and the explicit serving settings. It
uses loopback 3979 and the source copy, never migrations. T3's shared preview
browser drives real keyboard/button input. Assertions in
`tests/dated-writer/browser-checks.mjs` check exact CodeMirror/textarea bytes
and identical serialized Review retries. The trial proved stale Review
comparison/recovery, a lost first reply with a second draft, simultaneous
claimed editor and browser drafts through focus/disconnect, a second browser
edit while unavailable, preserved external bytes and recovery of both texts
into one saved note. Page consumers agree after restart and exact rebuild.
Past Today reports unavailable while a current synthetic brief and unrelated
page reads work; the phone and wall brief functions also retain the LoR brief
during the dated disconnect. Notes author and history labels, actual
slug recovery guidance and no absolute path exposure were checked at desktop
and phone width. Private screenshots/JSON and command logs were handed to the
coordinator outside Git. Fixture processes and preview tabs were closed.

### Production and residual limits

No heavy build, deployment, live data, outbound send, push, merge or second
agent was used. The coordinator reported a successful first boat bundle and
isolated production HTTP/browser trials; final production verification must
use this submitted tree, including the later author/guidance UI fixes. The
runbook's Production bundle gate lists the exact bundle dependencies and
repeatable `scripts/serve.mjs` HTTP/UI checks with explicit synthetic settings,
missing credentials/configuration, disconnected storage and ordinary reversal.
Independent review and the final production check belong to the coordinator
before adoption. Process-loss tests do not prove a hardware power-cut or
network-filesystem guarantee. Unsaved external editor buffers remain outside
any file protocol. No cleanup of preserved originals is part of the switch.
