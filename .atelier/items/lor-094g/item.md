---
schema: atelier.item
schema_version: 3
id: lor-094g
title: Keep next tasks readable beside the inspector and distinguish logged habits from sensed activity
status: in_review
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:fbca284339a1005f0642470d3fbd192928de9c6e0c116b87836ac08d7f957e62
ready: null
trivial: null
caused_by: null
created_at: 2026-12-18T03:37:08.462Z
---

## Goal

Choose and open a next task even with the inspector open. See which targets are met and how many habits were logged without mistaking phone evidence for progress.

## Ready for review

- [x] At 1280 by 800, project titles, next actions and One-offs / Admin facts stay readable with and without the inspector. Titles look actionable and work by keyboard and on phone widths.
- [x] Goals and Today identify rolling seven-day totals and show met hour targets at full width. Review identifies its Monday to Sunday calendar week.
- [x] Today and Goals lead with daily or rolling habit log counts. Phone evidence is separate, clearly sensed, and never counts. Missing evidence cannot contradict real logs.
- [x] Regression checks pass and verify-lor captures the changed flows on synthetic data.

## Scope

The Goals list, Today habit and goal rows, Review period labels, their data helpers and regression checks. Preserve the phone app, time accounting, calendar comparisons and existing navigation.

## Report

Next actions and Admin tasks give titles a full line and wrap the facts beneath them. The project grid uses available room. Selection controls scroll and focus so a phone tap reveals the task and Escape returns to the title.

Goals and Today count habit completions from the same query. Only Today needs the phone summaries, and those now identify their source and period. The shared evidence strings also reach device and CLI readers. The counts, target rules and time windows did not change. Above target, the meter stays full and the amount stays visible. Review names its Monday to Sunday week.

At 3abd65cd, after merging lor-bd21, tsc and 364 pure tests passed. The 27 focused database tests passed on the habit, history and review suites. Verify-lor ran Goals and Today on synthetic data at port 3857, with 54 and 108 checks and no browser errors. Chrome tested 1280 by 800 with and without the inspector, 1100px, 412px and a 390px emulated touch screen. No physical device or live service was used.

Evidence and logs are in /home/supadava/ade-session/2026-12-18/evidence/goals/README.md.

Round one found that opening the inspector at the top of the page scrolled the desktop header out of view. Fixed in 08456fd9. Only the stacked inspector now requests a scroll. The new 1280 by 800 assertion checks that scrollY stays zero when focus reaches the desktop inspector. All 55 Goals checks passed again, including the phone tap, and tsc passed. An additional 49 database tests passed across Today, project cards, device reads, demo data and next actions.
