---
schema: atelier.item
schema_version: 3
id: lor-pb4f
title: "verify-lor's checkout copy can fill /tmp's quota and break every agent's tests: put it under /var/tmp"
status: open
mission: null
labels: []
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-12-25T08:39:11.473Z
---

## Goal

A verification run cannot fill `/tmp` for everyone else. `verify-lor up` copies the checkout, builds it and serves it from `/tmp/lor-ui-<checkout>` (`COPY` in `.claude/skills/verify-lor/verify.mjs`). `/tmp` is a 7.5 GB tmpfs with a per-user quota, shared by every agent on this host, and only `down` deletes the copy.

Measured on 2026-12-26: 14 old copies are still there, but the 3-day clearing of `/tmp` has emptied them, so this repository's `lor-*` entries hold about 42 MB. The space in use that day belonged to other things. The risk is a day with several live copies.

## Ready for review

- [ ] The copy goes under `/var/tmp` by default. `LOR_VERIFY_COPY` still overrides it, and `up`, `down`, the overlap guards and their messages work with the new place.
- [ ] The verify skill and its feature notes name the new place.
- [ ] `tests/verify-lor.test.ts` passes.

## Scope

- `.claude/skills/verify-lor/`, and its tests.
- Where evidence goes is lor-ea15. Do not delete copies other checkouts left.
- Worth fixing on the way: the tests leave their fixture folders behind, about 10,000 small ones in `/tmp` on 2026-12-26. Most come from `tests/whatsapp/`, `tests/lab/serve.test.ts` and `tests/lab/publish.test.ts`.
