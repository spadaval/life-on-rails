---
schema: atelier.item
schema_version: 3
id: lor-g0ry
title: The Goals browser check passes again now that the rail has Review
status: in_review
mission: lor-c0o2
labels: []
priority: medium
blocked_by: []
implementers:
- thread:delegated-task:command%3Amcp%3A01033b48-f867-44e6-b3d6-41e36912fad9%3Adelegate-task%3A60325782-2f09-4cae-bd0b-dfdbb3c979e9
ready: null
trivial: null
caused_by: null
created_at: 2026-12-13T00:16:09.728946647Z
---

## Goal

The verify skill's Goals flow passes on `main`, so the mission's integrated checks are green. The mission's closing verification found it failing at HEAD `a3115060`: `scripts/ui-check.mjs:789` expects the rail to read Today, Time, Goals, People, Notes, and lor-0j7o added Review. The script stops there, so every Goals assertion after it has not run on the integrated tree. Evidence: `~/lor-evidence/lor-c0o2/flows/goals/goals.log`.

## Done when

- [x] `node .claude/skills/verify-lor/verify.mjs screen goals <out>` passes from start to end on the item's branch, with the rail assertion expecting Review between Goals and People.
- [x] Any Goals assertion that fails after the rail check is fixed at its cause: the check where it is stale, the product where the product is wrong. The Report says which.
- [x] The Today, People, Notes and Clock flows still pass.

## Scope

`scripts/ui-check.mjs`, and product code only where a later Goals assertion shows a real defect from this mission's items. No deployment and no live data.

## Report

The Goals flow passes end to end again (41 `ok` lines, `~/lor-evidence/lor-g0ry/goals/goals.log`). The only failure was the stale check: `scripts/ui-check.mjs:789` now expects the rail to read Today, Time, Goals, Review, People, Notes. No Goals assertion after the rail check failed, so no product code changed. `.claude/skills/verify-lor/references/features/goals.md` said the rail read Today, Goals, People, Notes (already missing Time); it now names all six.

Today, People and Notes pass (`~/lor-evidence/lor-g0ry/{today,people,notes}`). Clock passes on the demo set (`verify.mjs demo`, then `screen clock`, `~/lor-evidence/lor-g0ry/clock/clock.log`). Run straight after the other flows it fails, because those flows add rows and the next event is no longer the demo's 09:30 one; its comment says it is meant for the demo set, so that is how the flow is designed, not a regression.

The worktree needed `node_modules` symlinked to the main checkout's before `verify.mjs up` would build (untracked, ignored).
