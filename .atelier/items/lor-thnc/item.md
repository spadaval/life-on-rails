---
schema: atelier.item
schema_version: 3
id: lor-thnc
title: The wall and People stop showing wrong or failure-shaped numbers
status: open
mission: lor-l9a7
labels:
- chain
- feature
priority: medium
blocked_by:
- lor-w2tw
implementers: []
ready:
  by: conversion
  at: 2026-11-10T06:11:15.864911794Z
trivial: null
caused_by: null
created_at: 2026-11-10T06:11:15.864911794Z
---

## Goal

The figures LoR shows are true, and where nothing was measured it says so. Seen on 10 November: Today said "14h remaining of the waking day" at 00:02; a past day said "23h 4m recorded" where the time was unlabelled place fill; five of seven goals read "0 / Nh this week"; the wall set "late" in bold; People's default list held carrier short codes, places and organisations, with "1385 days past the cadence" in the warning colour.

Today was fixed by 575d53b5 (lor-5soc's reset): before the waking day it says when the day starts, a past day shows counted time with the rest named as not counted, and a goal with no hours reads "No data yet". The wall and People still have the rest, checked on 2026-12-26.

## Done when

- [ ] A goal with no committed time in the window reads "no data" on the wall's Goals frame, with no empty meter (`goalsHtml` in `src/server/trmnl/frame.ts` draws "0 / Nh" and the meter). A goal with any committed time reads as now. A test covers both, and a Goals frame is rendered and looked at.
- [ ] The wall's Tasks and Goals frames draw "late" in the regular weight (`.late` is 600 today).
- [ ] `important()` in `src/server/people.ts` no longer counts a contact as important for not coming from Google. An entity whose only identifiers are short codes (phone numbers of six digits or fewer) is not important for contact within 90 days either; it still lists with a page, a cadence or priority, and under All. Places are left out of every people filter. Organisations are unchanged. A database test covers: a contact not from Google with no page, cadence or recent contact (out); a short code texted yesterday (out of the default list, in All); a short code with a cadence (in); a place (out); a person with a cadence (in); an organisation in touch yesterday (in, as today).
- [ ] Overdue days on People are drawn in the secondary ink.
- [ ] `verify-lor screen people` passes on the test server, with screenshots as receipts. The people flow's organisation (Acme, `scripts/ui-check.mjs`) still lists and takes a cadence.
- [ ] `pnpm test`, `pnpm test:db` and `pnpm typecheck` pass.

## Scope

`src/server/people.ts`, the people route's styling, `src/server/trmnl/frame.ts`, tests. No change to scores, targets or cadences.

## Context

- DESIGN.md names the inks.
