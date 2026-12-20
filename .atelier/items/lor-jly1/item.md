---
schema: atelier.item
schema_version: 3
id: lor-jly1
title: Keep a journal and ordinary Notes editable when an installed topic cannot open
status: in_review
mission: lor-pki9
labels: []
priority: medium
blocked_by:
- lor-zxxk
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3Aa683da5e-c3ba-49fe-9fb1-552d3e878819
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T04:35:44.836Z
---

## Goal

Readers see the latest published text across both groups. Losing access
to one group does not erase an editor draft or block unrelated notes.

## Ready for review

- [x] Detect installed groups from serving boot, jobs-off and direct handler
  entry points. Exercise complete, omitted, partial, wrong and disconnected
  settings per group, both outages, inactive topic control after reversal,
  and missing or damaged membership and guards. Do not install anything
  at boot. Prove access to the other group and ordinary pages after restart.
- [x] Route mixed and exact reads, creates, updates and operation IDs through
  one registration with the [lock and scope rules](../../missions/lor-pki9/decisions.md#choose-the-readable-groups-before-returning-any-text).
  Test both orders of two pending ref moves on the very first mixed read.
  Inject a failure between repairs, confirm neither repair leaks and retry.
  Test a concurrent save, writer replacement and a closed pool binding.
- [x] Exercise the API, CLI, Notes and direct readers for search, links,
  backlinks, context, graph, history, changes and attribution. Refuse or
  exclude stale derived data. Distinguish a verified missing topic from
  an unavailable one. Test enrolled duplicate creation and an ordinary
  new topic. Preserve digest guidance, new dates and brief behavior.
- [x] Show only verified current relative editor destinations and the matching
  file command. Check unsaved text across focus and refused saves, stale
  base, disk conflict, a lost reply with edits during save, manual retry
  and navigation away and back. No stale mount or automatic file import.
  Provide testable UI states for the final browser exercise.
- [x] Apply the shared [settings table](../../missions/lor-pki9/decisions.md#settings-after-a-switch).
  Reopen after reversal with off and both paths. Check single-marker
  outages in one vault independently of missing configuration.
- [x] Clear all three LOR_TOPIC settings beside the dated settings in
  scripts/ui-dev.sh, scripts/ui-server.sh and the verify-lor launcher.
  Add blank entries to .env.example. Use sentinels to prove the isolated
  tools cannot load inherited operator settings.

## Scope

Own server configuration and startup, pool registration, page clients,
Notes, scoped editor behavior, test launchers, .env.example and tests. Reuse the public
operator hooks. Use actual app paths and isolated sockets where applicable.
Do not change backup settings parsing, file commands or ownership policy.


## Report

Notes keeps the healthy journal, ordinary notes and verified unenrolled SQL
topics usable when another installed group loses settings or its marker.
[Serving](../../../src/server/memory/pageServing.ts) discovers ownership in
normal boot and direct/jobs-off handlers, with one registration per pool.
Mixed reads acquire locks `(190027,1)` then `(190027,2)`, repair both SQL
projections in one transaction and clear both write overrides before returning
text. Exact operations verify only their own group. Startup never installs
ownership or repairs guards. Reversed topics serve newer SQL with matching
`off` settings or all topic settings omitted.

Structurally deleted SQL control/member tables are a separate limit, accepted
by the lead under the mission's destructive owner changes boundary. Surviving
triggers can reject even an ordinary save with SQLSTATE `42P01`. The tests prove
that refusal changes neither the ordinary page nor its history, while scoped
healthy reads remain available. No trigger is bypassed, replaced or repaired.
[The runbook](../../../docs/installed-topic-writer.md#serving-and-editing-in-notes)
describes preserving the source and drafts, recovering complete matching
metadata and guards on an isolated copy, and verifying reads and writes there.
The lead owns the separate follow-up. Missing settings/markers with intact SQL
permit actual healthy-group and ordinary saves; these cases are tested
independently from structural damage.

Notes excludes unavailable pages and their derived links, backlinks, missing-link
suggestions, graph nodes, history and destinations. Unknown membership excludes
the whole namespace. Verified missing topics retain their SQL create path;
enrolled duplicates refuse. Relative file destinations and the matching
`lor-topic review` or `lor-journal review` command appear only at verified current
heads. Outages clear cached destinations while retaining the mounted editor.
The existing pending-request and newer-draft handling remains in place; no file
is imported automatically. The isolated launchers clear all six topic/dated
settings, and executable environment-assignment checks use fictional sentinels.

Validation passed serially on the assigned synthetic socket and disposable
source, recovery and backup databases, with Node 22, an empty env file,
private synthetic HOME and jobs disabled. Tests used the direct Vitest entry
point, one worker and no file parallelism.

| Check | Passed |
| --- | ---: |
| Installed serving, `vitest.installed-page-serving.config.ts` | 31 |
| Dated writer | 103 |
| Topic writer | 27 |
| Mixed writer | 37 |
| Installed topic operator | 46 |
| Existing memory | 21 |
| Page archive and connection | 34 |
| Pure suite | 443 |
| Total | 742 |

`node node_modules/typescript/bin/tsc --noEmit` and `git diff --check` pass.
The serving tests include both first-read publication orders, failure between
repairs and retry, independent-pool concurrent save, closed/replaced bindings,
fresh-process boot/direct entry, cold and warm single/dual marker outages,
settings combinations, per-group damaged controls/membership/guards,
API/loopback CLI receipts, exact history and attribution comparisons, disk draft
preservation and refusal of stale/reused editor requests. Existing trial fixtures
now close the serving registration before resetting their database.

Production build and browser acceptance remain with the parent in `lor-b29s`,
as assigned. This report makes no production-browser claim. The
[fixture and state checklist](../../../docs/installed-topic-writer.md#synthetic-serving-checks-and-production-ui-inputs)
cover focus, refused saves, stale bases, disk conflict, lost reply during typing,
manual retry and navigation, using the existing Notes delivery barriers.
Independent backup and author commands were left to their owning items.
No live services, real jobs, external network, operator settings or other
checkouts were used. The item started at merge base `88316e277b7d`; its branch
remains checked out. Nothing was pushed or merged, and independent review is
the parent's next step.
