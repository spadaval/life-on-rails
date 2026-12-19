---
schema: atelier.item
schema_version: 3
id: lor-uzm7
title: Enter the assistant directory before reserving a job so a failed cd leaves it queued
status: in_review
mission: null
labels: []
priority: medium
blocked_by: []
implementers:
- mcp:launch:8247f0f2b7ef454bbda89fc973b64348e6044eda865d725d2e3e61cdf97e5be2
ready: null
trivial: null
caused_by: null
created_at: 2026-12-19T18:48:49.146Z
---

## Goal

A job must stay in the queue if its worker cannot enter the workspace.
After lor-ll5s, the work runner validates the path but still reserves
before changing directory. A move in that interval strands the assignment
without a worker or interruption report.

## Ready for review

- [x] Reproduce a directory disappearing between validation and entry.
      The command fails with no reservation, launch or interruption.
- [x] Check a successful reservation from the configured directory, the
      versioned first claim, a refused reservation and interruption on
      failed launch. Run runner and disposable database rehearsals.

## Scope

The work runner and its offline tests. Keep the existing reservation
protocol, default route and other launchers. No service change.

## Report

A deterministic test removed the destination after validation and before
entry. The original script still called `work reserve`. The fixed script
exits without touching the queue. On success the reservation and worker
now start in the same directory. A refused launch still reports the
interruption against the exact reserved version.

The 38 channel and runner tests and 30 database tests passed with delivery
disabled and a disposable socket database. Shell syntax, typecheck and
Atelier checks passed. A kill after reservation still requires inspection.
