---
schema: atelier.item
schema_version: 3
id: lor-jly1
title: Keep a journal and ordinary Notes editable when an installed topic cannot open
status: open
mission: lor-pki9
labels: []
priority: medium
blocked_by:
- lor-zxxk
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T04:35:44.836Z
---

## Goal

Readers see the latest published text across both groups. Losing access
to one group does not erase an editor draft or block unrelated notes.

## Ready for review

- [ ] Detect installed groups from serving boot, jobs-off and direct handler
  entry points. Exercise complete, omitted, partial, wrong and disconnected
  settings per group, both outages, inactive topic control after reversal,
  and missing or damaged membership and guards. Do not install anything
  at boot. Prove access to the other group and ordinary pages after restart.
- [ ] Route mixed and exact reads, creates, updates and operation IDs through
  one registration with the [lock and scope rules](../../missions/lor-pki9/decisions.md#choose-the-readable-groups-before-returning-any-text).
  Test both orders of two pending ref moves on the very first mixed read.
  Inject a failure between repairs, confirm neither repair leaks and retry.
  Test a concurrent save, writer replacement and a closed pool binding.
- [ ] Exercise the API, CLI, Notes and direct readers for search, links,
  backlinks, context, graph, history, changes and attribution. Refuse or
  exclude stale derived data. Distinguish a verified missing topic from
  an unavailable one. Test enrolled duplicate creation and an ordinary
  new topic. Preserve digest guidance, new dates and brief behavior.
- [ ] Show only verified current relative editor destinations and the matching
  file command. Check unsaved text across focus and refused saves, stale
  base, disk conflict, a lost reply with edits during save, manual retry
  and navigation away and back. No stale mount or automatic file import.
  Provide testable UI states for the final browser exercise.
- [ ] Apply the shared [settings table](../../missions/lor-pki9/decisions.md#settings-after-a-switch).
  Reopen after reversal with off and both paths. Check single-marker
  outages in one vault independently of missing configuration.
- [ ] Clear all three LOR_TOPIC settings beside the dated settings in
  scripts/ui-dev.sh, scripts/ui-server.sh and the verify-lor launcher.
  Add blank entries to .env.example. Use sentinels to prove the isolated
  tools cannot load inherited operator settings.

## Scope

Own server configuration and startup, pool registration, page clients,
Notes, scoped editor behavior, test launchers, .env.example and tests. Reuse the public
operator hooks. Use actual app paths and isolated sockets where applicable.
Do not change backup settings parsing, file commands or ownership policy.
