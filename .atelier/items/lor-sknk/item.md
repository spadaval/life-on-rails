---
schema: atelier.item
schema_version: 3
id: lor-sknk
title: Serve day and week edits through the ordinary clients and prove a reversible switch
status: building
mission: lor-wogz
labels: []
priority: medium
blocked_by:
- lor-dwp5
- lor-r2pv
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A0e61f4e5-802d-443a-b334-cfbf2a6a389f
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T20:06:53.160Z
---

## Goal

Use the normal clients to work on a day and a week after switching the
originals. Demonstrate recovery before anyone uses the operator command.

## Ready for review

- [ ] Wire the explicit dated mode through the shared page and read
      boundaries from lor-r2pv. Check serving startup, direct handlers,
      jobs-off fixtures and the older unconfigured process. No automatic
      enrollment at boot. Verify normal behavior when disabled.
- [ ] Exercise the nightly page commands, a day read, a first weekly
      Review save and an edit, Notes, search, history, links, context
      and changes. Compare every consumer and control in decisions.md,
      including untouched brief readers. Show the editing destination.
- [ ] Use focused browser tests for Today, Review and Notes. Drive a
      stale version, lost reply, external editing session, blocked save
      and recovery with exact draft preservation. Prove a second edit
      during an unavailable view cannot overwrite earlier work.
- [ ] Exercise the complete operating guide on synthetic data. Include
      drain, freeze, restore verification, final delta, app and file
      edits, new dates, interrupted writes, rebuild, fresh backup and
      restore, reversal and a later database edit. Compare counts, bytes,
      ownership, references and controls after each phase.
- [ ] Update the product spec, operator settings, CLI and runbook. Check
      disposable launcher isolation. Run unit and database suites,
      focused writer and browser trials, typecheck and repository checks.
      Record production bundle verification separately before adoption.
- [ ] Exercise first creates through the real nightly CLI and POST with
      and without an ID, and Review at an ISO week-year boundary. Drop
      replies and retry. Confirm one version and one page per date.
- [ ] Keep simultaneous browser and editor drafts across a focus refresh
      and refused save. Test an unavailable dated view alongside a working
      brief and unrelated page. Assert JSON day bytes and trimmed display
      separately. Prove stale commands fail after reversal.

## Scope

Integration and evidence only. No real page contents, host configuration,
outbound delivery, operator activation or changes to unrelated writers.
