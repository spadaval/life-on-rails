---
schema: atelier.item
schema_version: 3
id: lor-08go
title: Repeat a lost reply after restart and restore on the installed release
status: building
mission: lor-6dc7
labels: []
priority: medium
blocked_by:
- lor-181w
- lor-c62r
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-22T14:06:43.783Z
---

## Goal

Prove the [mission outcome](../../missions/lor-6dc7/mission.md#success-criteria)
with the production web build, emulator, separate local receiver and
two offline snapshots. Make the trial reproducible.

## Ready for review

- [ ] Exercise accepted and uncertain sends through the compiled web
  and phone clients. Lose a reply after commit, restart the service,
  and check before editing. Interrupt the path between handoff and
  observation. Record the independent counts, outcomes, same-text
  repeats and next drafts on each surface.
- [ ] Compare an earlier matched set with one holding both receipt and
  uncertain attempt. Restore with the source unavailable. Confirm no
  side effect on check and verify the other evidence named in the
  mission. Keep the tests independent of any real account.
- [ ] Verify old and new client combinations. Record operator recovery
  and rollback boundaries, client lifetimes, exact build inputs, test
  commands and any remaining unverified behavior.
- [ ] Span the lost response and following route refresh with a
  service outage. Restore service in the same tab. Check the original
  submission, including after midnight and when a quoted message has
  left the recent inbox. No extra delivery, retyping or hard reload.

## Scope

Integrate [web](../lor-181w/item.md) and [phone](../lor-c62r/item.md).
Use the existing release and backup paths. No changes to production
semantics as a substitute for an independent trial.
