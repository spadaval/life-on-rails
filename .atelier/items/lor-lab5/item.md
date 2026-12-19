---
schema: atelier.item
schema_version: 3
id: lor-lab5
title: Keep unrelated searches usable when a page writer is disconnected
status: building
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T21:17:41.578Z
---

## Goal

An unavailable page store should not block looking up a person, task
or observation. A mixed search must see a verified page view. Two
registered writers currently run separate transactions, so one can
reconcile a pending edit while the query reads the older view in the
other. Fix both reader boundaries from lor-r2pv/1-ntqd.1 and 1-ntqd.3.

## Ready for review

- [ ] Disconnect the topic repository. Find a real non-page result and
      check that default, empty-filter and mixed searches still refuse
      unverified pages. A blank query should need no reads.
- [ ] Prevent a second writer from hiding an uncommitted projection
      during a composite read. Prove refusal without changing the
      first registration, clean detachment, and isolation by pool.
- [ ] Update the rehearsal guidance. Run the writer and API tests,
      typecheck, unit tests and repository checks on fictional data.

## Scope

One active writer per registered pool is enough for the current
rehearsals. They run separately. Keep distinct database pools independent
and the default unregistered path unchanged. Do not change a live
setting, change the schema or build a transaction coordinator.
