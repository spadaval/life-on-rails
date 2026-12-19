---
schema: atelier.item
schema_version: 3
id: lor-31i5
title: Prove a mail receipt stays hidden across adjacent change-feed windows
status: changes_requested
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T19:30:46.378Z
---

## Goal

The database suite at ab2fcb12 sometimes loses the visible agent log in
the mail recovery check. PostgreSQL can store an arrival later than the
millisecond returned by the next JavaScript clock read. Prove the real
log appears once and only once and internal receipts never appear.

## Ready for review

- [x] Put the two internal receipts and the agent log on the same day.
      Prove both the feed and timeline hide only the receipts.
- [x] Check adjacent windows across a fractional millisecond with the
      boundary returned by the API. Keep the existing page and late
      observation test independent of elapsed wall time.
- [x] Run the affected tests and the complete database suite against a
      disposable cluster. Keep timeouts and production behavior unchanged.

## Scope

Test fixtures and assertions only. Use the existing per-request clock
and real database timestamps without sleeps or retries.

## Report

The real CLI and API still create the message, run and effect receipt.
The test places those internal records on a fixed boundary and the log
406 microseconds later, reproducing an arrival observed between two JS
clock ticks. The first response hides the two records, the next response
includes the log once, and the third excludes it. A spanning request
including all three verifies the count and the returned list together.
The timeline shows the same log on the same day. In the late event and
page check both arrivals use the same instant after the last seed page.
Only the requested page can qualify, even under a fixed app clock.

The mail and memory suites passed all 39 tests. The complete database
suite passed 277 tests on an isolated local cluster. Typecheck passed.
Production code and timeouts did not change. After bringing in the
Notebook fixture repair from lor-ofar, all 425 unit tests passed too.

### Responses

- 1-oti7.1: fixed in da6d1f6577847dab2a690700ba0c061c710161b5
- 1-oti7.2: fixed in da6d1f6577847dab2a690700ba0c061c710161b5
