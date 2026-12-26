---
schema: atelier.item
schema_version: 3
id: lor-ea15
title: 'verify-lor evidence in /tmp/lor-verify is deleted after 3 days: write it somewhere that lasts'
status: draft
mission: null
labels:
- verification
priority: medium
blocked_by: []
implementers: []
ready: null
trivial: null
caused_by: null
created_at: 2026-11-08T19:46:11.996927499Z
---

## Goal

Evidence that a report points at lasts. `verify-lor` writes it to `/tmp/lor-verify/<checkout>` (`OUT` in `verify.mjs`), and this host clears anything in `/tmp` that is untouched for 3 days, sooner than the next reboot. On 2026-12-26 the records name 119 different paths there, and only two files are left in the whole folder. What the old receipts pointed at is gone, so there is nothing to move.

## Done when

- [ ] The verify skill keeps its evidence (screenshots, flow logs, API responses) by default in a directory that neither a reboot nor the 3-day clearing of `/tmp` empties, apart from its build copy, which may stay disposable. `.claude/skills/verify-lor/SKILL.md` says where.

## Context

Found while running mission lor-ncpw (2026-11-08).

## Links

Relationships of the old record that the new format has no field for.

- discovered_from: lor-pmzz (Layout versions in LoR at schema version 2, with a history page)
