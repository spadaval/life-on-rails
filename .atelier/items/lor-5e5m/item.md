---
schema: atelier.item
schema_version: 3
id: lor-5e5m
title: Open tomorrow’s plan from Today and future time links
status: changes_requested
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:d725dc0cbadbc1884e4a73a97bd768d812bfbd00402fb06cf7a81032cf636124
ready: null
trivial: null
caused_by: null
created_at: 2026-12-18T03:37:01.929Z
---

## Goal

Let the owner see tomorrow’s commitments, available stretches and personal deadlines from Today, Time or a dated link. Keep past days available for review.

## Ready for review

- [x] Future steps and dated links open Calendar with the right navigation highlight. Past review, current Time and a direct Calendar date picker work.
- [x] Calendar shows personal tasks due that day alongside events and available stretches, handles incomplete data honestly and offers actual time only through today.
- [x] Automated tests and test-server captures cover day boundaries, DST, missing data, narrow screens and read-only browsing.

## Scope

Web day navigation, Calendar reads and presentation, related tests and docs. No timer, session or task mutations, live data or deployment.

## Report

Plan tomorrow and future links from Today or Time open Calendar. The server resolves the date in LoR’s time zone before loading any time log. The Calendar date picker changes the plan without editing it. Actual time stays available through today. Calendar keeps the elapsed-gap labels from lor-bd21. The rail distinguishes Today and Time while following a dated link.

Deadlines are active or waiting personal tasks due on the selected civil day. Each opens in Goals. They remain available when calendar coverage is missing. Events and open stretches use the existing calendar mirror and waking window.

After merging lor-bd21, pnpm typecheck, 362 unit tests and 12 Today database tests passed. The database tests covered both DST changes with an open timer. The verify-lor dates flow drove keyboard and link navigation, both future URLs, the date picker, missing and out-of-window data, earlier review and the switch to current Time at midnight. One rail item was active at each check. The browser logged no errors and time blocks, commitments and tasks matched before and after browsing. Synthetic captures and dates.log are in the session evidence folder under dates. No live data, deployment or device changes.

The first review found that the browser could send a partial year or month while typing. The native date field now keeps the draft until Enter or Go. The dates flow types 2026 into the year and then 04152026 into the whole field, checks each unsubmitted value and confirms the resulting date. It also checks Go. The revised browser run, typecheck and 362 unit tests passed after syncing the Search and People changes.

### Responses

- 1-71c6.1: fixed in 4a72980a080bd903da9b7b4c8db7efdc0f310dec
