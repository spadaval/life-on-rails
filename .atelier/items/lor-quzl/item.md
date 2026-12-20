---
schema: atelier.item
schema_version: 3
id: lor-quzl
title: Keep unrelated notes available when the reviewed files are offline
status: building
mission: lor-ovu6
labels: []
priority: medium
blocked_by:
- lor-prmg
implementers:
- thread:delegated-task:command%3Amcp%3Aaf7b7559-51e8-45d0-b4b3-60f2bf494ca4%3Adelegate-task%3A1b18fb3c-c170-4582-bf89-788b934eb2d5
ready: null
trivial: null
caused_by: null
created_at: 2026-12-20T08:29:36.690Z
---

## Goal

Let the application serve an expanded installation without leaking a
reserved or stale page. Keep unselected siblings and the journal usable
through a publisher outage.

## Ready for review

- [ ] Use `validateTopicEvidence` in discovery, including cold selection
  with SQL format 3 and disk format 2. Check the
  [accepted formats](../../missions/lor-ovu6/decisions.md#accepted-storage-formats).
- [ ] Replace the interim serving refusal using the shared dispatch
  contract. Exercise scopeFor, select, owns, update, create and digest
  dispatch for reviewed, reserved, unselected and uncertain non-topic
  slugs. Use locked ID and slug evidence on the first read and in Notes
  fallback. Test confirmed digest and bound rows under membership damage.
  Never expose a stale link or offer to recreate a hidden page.
- [ ] Use the verified inventory for cold and warm starts, exact operations
  and mixed reads. Exercise active, pending and reversed ownership, stale
  handles, lost settings, missing markers and damaged membership. Test
  client races in separate pools.
- [ ] Verify Notes, API, CLI, history, search, graph, context, links and
  digest checks. Keep the mounted draft through focus and a refused save,
  with no stale destination, missing-link recreation or authority change.
  Show the correct edit command on the first healthy read.
- [ ] Retain the frozen installation and dated-only behavior. Test an
  ordinary SQL edit and journal save during a note outage. Keep structural
  guard damage distinguishable. Run focused and regression tests and
  typecheck.

## Scope

Own application serving, the destination and Notes refusal paths. Use
the publisher's verified evidence. Keep installations, automatic jobs,
operational owners, assistant role selection and file admission out of
serving.
